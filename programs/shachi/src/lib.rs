//! Shachi: capped, leveraged bets on CoinGecko leaderboard markets.
//!
//! A market is one number the keeper posts from CoinGecko: a duel's market-cap ratio (challenger / leader) or a
//! race coin's growth vs the pack, scaled by 1e9, with the SHA-256 of the CoinGecko response it came from.
//! A position stakes test USD on that number going up (long) or down (short) by the end of its round:
//!
//!   payout = net stake * clamp(1 + lev * move, 0, 4)      move = value_at_expiry / entry - 1 (negated for short)
//!
//! so the most you can lose is your stake and the most you can win is 3x it. The vault locks the max payout at open,
//! so winners are always paid. Anyone can settle once the round has ended.
use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, MintTo, Token, TokenAccount, Transfer};

declare_id!("HMN1aRWQcAGJjp6d952oPGMJZe17NPQUw7iGUFe5czZF");

pub const SCALE: u64 = 1_000_000_000; // market values are fixed point, 1e9 = 1.0
pub const USD: u64 = 1_000_000; // test USD has 6 decimals
pub const MAX_MULT: u64 = 4; // payout cap: 4x net stake, i.e. +3x profit
pub const FEE_BPS: u64 = 40; // 0.4% open fee, kept by the vault
pub const MIN_LEV: u8 = 2;
pub const MAX_LEV: u8 = 10;
pub const MIN_ROUND: i64 = 5 * 60;
pub const MAX_ROUND: i64 = 8 * 86_400;
pub const MAX_STALE: i64 = 10 * 60; // a market must have a value from the last 10 minutes to open
pub const SETTLE_WINDOW: i64 = 30 * 60; // the settle value is the first one posted within 30 minutes of expiry
pub const FAUCET: u64 = 1_000 * USD;
pub const POINTS: usize = 24;

#[program]
pub mod shachi {
    use super::*;

    /// One-time setup: config, the test USD mint and the vault, all owned by the config PDA.
    pub fn initialize(ctx: Context<Initialize>, keeper: Pubkey) -> Result<()> {
        let c = &mut ctx.accounts.config;
        c.admin = ctx.accounts.admin.key();
        c.keeper = keeper;
        c.mint = ctx.accounts.mint.key();
        c.vault = ctx.accounts.vault.key();
        c.locked = 0;
        c.bump = ctx.bumps.config;
        Ok(())
    }

    pub fn set_keeper(ctx: Context<AdminOnly>, keeper: Pubkey) -> Result<()> {
        ctx.accounts.config.keeper = keeper;
        Ok(())
    }

    /// Admin adds test USD liquidity to the vault.
    pub fn seed_vault(ctx: Context<SeedVault>, amount: u64) -> Result<()> {
        let c = &ctx.accounts.config;
        mint(&ctx.accounts.token_program, &ctx.accounts.mint, &ctx.accounts.vault.to_account_info(), c, amount)
    }

    /// Devnet faucet: tops a wallet up to 1,000 test USD.
    pub fn faucet(ctx: Context<Faucet>) -> Result<()> {
        let have = ctx.accounts.user_token.amount;
        require!(have < FAUCET, ShachiError::FaucetFull);
        let c = &ctx.accounts.config;
        mint(&ctx.accounts.token_program, &ctx.accounts.mint, &ctx.accounts.user_token.to_account_info(), c, FAUCET - have)
    }

    /// Keeper posts a market's latest CoinGecko value. `id` is sha256(label); the first post creates the market.
    pub fn post_value(ctx: Context<PostValue>, id: [u8; 32], label: String, value: u64, source_hash: [u8; 32]) -> Result<()> {
        require!(value > 0, ShachiError::BadValue);
        let m = &mut ctx.accounts.market;
        if m.id == [0u8; 32] {
            require!(label.len() <= 64 && solana_sha256_hasher::hash(label.as_bytes()).to_bytes() == id, ShachiError::BadLabel);
            m.id = id;
            m.label = label;
            m.bump = ctx.bumps.market;
        }
        let now = Clock::get()?.unix_timestamp;
        require!(now > m.updated_at, ShachiError::TooSoon);
        let head = (m.head as usize + 1) % POINTS;
        m.head = head as u8;
        m.points[head] = Point { ts: now, value };
        m.value = value;
        m.updated_at = now;
        m.source_hash = source_hash;
        Ok(())
    }

    pub fn open_position(ctx: Context<OpenPosition>, nonce: u64, side: u8, lev: u8, stake: u64, round_secs: i64) -> Result<()> {
        require!(side <= 1, ShachiError::BadSide);
        require!((MIN_LEV..=MAX_LEV).contains(&lev), ShachiError::BadLeverage);
        require!((USD..=10_000 * USD).contains(&stake), ShachiError::BadStake);
        require!((MIN_ROUND..=MAX_ROUND).contains(&round_secs), ShachiError::BadRound);
        let now = Clock::get()?.unix_timestamp;
        let m = &ctx.accounts.market;
        require!(now - m.updated_at <= MAX_STALE, ShachiError::StaleMarket);

        let fee = stake * FEE_BPS / 10_000;
        let net = stake - fee;
        let max_payout = net * MAX_MULT;
        let c = &mut ctx.accounts.config;
        // the vault must already hold every max payout it has promised, plus this one
        require!(ctx.accounts.vault.amount + stake >= c.locked + max_payout, ShachiError::VaultFull);

        token::transfer(
            CpiContext::new(ctx.accounts.token_program.to_account_info(), Transfer {
                from: ctx.accounts.owner_token.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.owner.to_account_info(),
            }),
            stake,
        )?;
        c.locked += max_payout;

        let p = &mut ctx.accounts.position;
        p.owner = ctx.accounts.owner.key();
        p.market = m.key();
        p.nonce = nonce;
        p.side = side;
        p.lev = lev;
        p.stake = stake;
        p.net = net;
        p.entry = m.value;
        p.opened_at = now;
        p.expires_at = now + round_secs;
        p.max_payout = max_payout;
        p.bump = ctx.bumps.position;
        Ok(())
    }

    /// Anyone can settle after expiry. Pays the owner from the vault and closes the position (rent back to the owner).
    /// If the keeper posted nothing within the settle window, the stake is refunded in full.
    pub fn settle_position(ctx: Context<SettlePosition>) -> Result<()> {
        let p = &ctx.accounts.position;
        let now = Clock::get()?.unix_timestamp;
        require!(now >= p.expires_at, ShachiError::NotExpired);
        let payout = match settle_value(&ctx.accounts.market, p.expires_at) {
            Some(v) => payout(p, v),
            None => {
                require!(now > p.expires_at + SETTLE_WINDOW, ShachiError::NoSettleValue);
                p.stake
            }
        };
        let c = &mut ctx.accounts.config;
        c.locked = c.locked.saturating_sub(p.max_payout);
        if payout > 0 {
            let seeds: &[&[u8]] = &[b"config", &[c.bump]];
            token::transfer(
                CpiContext::new_with_signer(ctx.accounts.token_program.to_account_info(), Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.owner_token.to_account_info(),
                    authority: c.to_account_info(),
                }, &[seeds]),
                payout,
            )?;
        }
        emit!(Settled { position: p.key(), owner: p.owner, payout, stake: p.stake });
        Ok(())
    }
}

/// The first value posted at or after expiry, within the settle window.
pub fn settle_value(m: &Market, expires_at: i64) -> Option<u64> {
    m.points
        .iter()
        .filter(|pt| pt.value > 0 && pt.ts >= expires_at && pt.ts <= expires_at + SETTLE_WINDOW)
        .min_by_key(|pt| pt.ts)
        .map(|pt| pt.value)
}

pub fn payout(p: &Position, value: u64) -> u64 {
    let s = SCALE as i128;
    let mut moved = (value as i128) * s / (p.entry as i128) - s;
    if p.side == 1 {
        moved = -moved;
    }
    let mult = (s + p.lev as i128 * moved).clamp(0, MAX_MULT as i128 * s);
    ((p.net as i128) * mult / s) as u64
}

fn mint<'info>(tp: &Program<'info, Token>, m: &Account<'info, Mint>, to: &AccountInfo<'info>, c: &Account<'info, Config>, amount: u64) -> Result<()> {
    let seeds: &[&[u8]] = &[b"config", &[c.bump]];
    token::mint_to(
        CpiContext::new_with_signer(tp.to_account_info(), MintTo { mint: m.to_account_info(), to: to.clone(), authority: c.to_account_info() }, &[seeds]),
        amount,
    )
}

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub keeper: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    /// Sum of max payouts of open positions.
    pub locked: u64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, InitSpace)]
pub struct Point {
    pub ts: i64,
    pub value: u64,
}

#[account]
#[derive(InitSpace)]
pub struct Market {
    pub id: [u8; 32],
    #[max_len(64)]
    pub label: String,
    pub value: u64,
    pub updated_at: i64,
    /// SHA-256 of the CoinGecko response the latest value came from.
    pub source_hash: [u8; 32],
    pub head: u8,
    pub points: [Point; POINTS],
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub nonce: u64,
    /// 0 = long (the number goes up), 1 = short.
    pub side: u8,
    pub lev: u8,
    pub stake: u64,
    pub net: u64,
    pub entry: u64,
    pub opened_at: i64,
    pub expires_at: i64,
    pub max_payout: u64,
    pub bump: u8,
}

#[event]
pub struct Settled {
    pub position: Pubkey,
    pub owner: Pubkey,
    pub payout: u64,
    pub stake: u64,
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [b"config"], bump)]
    pub config: Account<'info, Config>,
    #[account(init, payer = admin, seeds = [b"mint"], bump, mint::decimals = 6, mint::authority = config)]
    pub mint: Account<'info, Mint>,
    #[account(init, payer = admin, seeds = [b"vault"], bump, token::mint = mint, token::authority = config)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump, has_one = admin)]
    pub config: Account<'info, Config>,
}

#[derive(Accounts)]
pub struct SeedVault<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = admin, has_one = mint, has_one = vault)]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Faucet<'info> {
    pub user: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = mint)]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub mint: Account<'info, Mint>,
    /// the user's token account for the test USD mint (the app creates the associated one first)
    #[account(mut, token::mint = mint, token::authority = user)]
    pub user_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
#[instruction(id: [u8; 32])]
pub struct PostValue<'info> {
    #[account(mut)]
    pub keeper: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = keeper)]
    pub config: Account<'info, Config>,
    #[account(init_if_needed, payer = keeper, space = 8 + Market::INIT_SPACE, seeds = [b"market", id.as_ref()], bump)]
    pub market: Account<'info, Market>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct OpenPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump, has_one = vault)]
    pub config: Account<'info, Config>,
    #[account(seeds = [b"market", market.id.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(init, payer = owner, space = 8 + Position::INIT_SPACE, seeds = [b"position", owner.key().as_ref(), &nonce.to_le_bytes()], bump)]
    pub position: Account<'info, Position>,
    #[account(mut, token::mint = config.mint, token::authority = owner)]
    pub owner_token: Account<'info, TokenAccount>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SettlePosition<'info> {
    pub settler: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump, has_one = vault)]
    pub config: Account<'info, Config>,
    #[account(address = position.market)]
    pub market: Account<'info, Market>,
    #[account(mut, close = owner, has_one = owner)]
    pub position: Account<'info, Position>,
    /// CHECK: receives the position's rent; checked against position.owner
    #[account(mut)]
    pub owner: UncheckedAccount<'info>,
    #[account(mut, token::mint = config.mint, token::authority = owner)]
    pub owner_token: Account<'info, TokenAccount>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[error_code]
pub enum ShachiError {
    #[msg("Side must be 0 (long) or 1 (short)")]
    BadSide,
    #[msg("Leverage must be 2x to 10x")]
    BadLeverage,
    #[msg("Stake must be 1 to 10,000 test USD")]
    BadStake,
    #[msg("Round must be 5 minutes to 8 days")]
    BadRound,
    #[msg("Market value is older than 10 minutes")]
    StaleMarket,
    #[msg("The vault can't cover this payout right now")]
    VaultFull,
    #[msg("Round hasn't ended yet")]
    NotExpired,
    #[msg("Waiting for the keeper's settle value")]
    NoSettleValue,
    #[msg("Market value must be positive")]
    BadValue,
    #[msg("Label must be at most 64 bytes and hash to the market id")]
    BadLabel,
    #[msg("One value per second per market")]
    TooSoon,
    #[msg("Wallet already has 1,000 test USD or more")]
    FaucetFull,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pos(side: u8, lev: u8) -> Position {
        Position { owner: Pubkey::default(), market: Pubkey::default(), nonce: 0, side, lev, stake: 100 * USD, net: 100 * USD, entry: SCALE, opened_at: 0, expires_at: 100, max_payout: 400 * USD, bump: 0 }
    }

    #[test]
    fn payout_is_linear_then_capped() {
        let v = |x: f64| (x * SCALE as f64) as u64;
        assert_eq!(payout(&pos(0, 5), SCALE), 100 * USD); // no move: stake back
        assert_eq!(payout(&pos(0, 5), v(1.02)), 110 * USD); // +2% at 5x: +10%
        assert_eq!(payout(&pos(0, 5), v(0.90)), 50 * USD); // -10% at 5x: half
        assert_eq!(payout(&pos(0, 5), v(0.70)), 0); // never below zero
        assert_eq!(payout(&pos(0, 5), v(2.0)), 400 * USD); // capped at 4x
        assert_eq!(payout(&pos(1, 5), v(0.98)), 110 * USD); // short mirrors
        assert_eq!(payout(&pos(1, 5), v(1.30)), 0);
    }

    #[test]
    fn settle_value_is_first_post_after_expiry() {
        let mut m = Market { id: [0; 32], label: String::new(), value: 0, updated_at: 0, source_hash: [0; 32], head: 0, points: [Point::default(); POINTS], bump: 0 };
        m.points[0] = Point { ts: 90, value: 1 };
        m.points[1] = Point { ts: 130, value: 3 };
        m.points[2] = Point { ts: 110, value: 2 };
        assert_eq!(settle_value(&m, 100), Some(2));
        assert_eq!(settle_value(&m, 100 + SETTLE_WINDOW + 50), None);
    }
}
