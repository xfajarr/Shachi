// ponytail: local .env for dev and `pnpm start`; on a host the real environment wins (loadEnvFile never overrides)
try { process.loadEnvFile(); } catch {}
