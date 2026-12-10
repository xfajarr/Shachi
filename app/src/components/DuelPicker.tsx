"use client";

import { useEffect, useRef, useState } from "react";
import type { Duel } from "@/lib/board";
import { TokenLogo } from "./TokenLogo";

/** Dropdown of every live duel, styled like Pango's asset switcher. */
export function DuelPicker({ duels, value, onChange }: { duels: Duel[]; value: number; onChange: (i: number) => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const d = duels[value];
  if (!d) return null;
  return (
    <div className="switch-wrap" ref={wrap}>
      <button className="asset-switch" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="pair-logos"><TokenLogo src={d.challenger.image} size={24} alt="" /><TokenLogo src={d.leader.image} size={24} alt="" /></span>
        {d.challenger.symbol} vs {d.leader.symbol}
        <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>{duels.length} duels</span>
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="m3.5 5.25 3.5 3.5 3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <div className="menu asset-menu" role="listbox" aria-label="Choose a duel">
          {duels.map((x, i) => (
            <button key={x.id} role="option" aria-selected={i === value} onClick={() => { onChange(i); setOpen(false); }}>
              <span className="pair-logos"><TokenLogo src={x.challenger.image} size={24} alt="" /><TokenLogo src={x.leader.image} size={24} alt="" /></span>
              <span className="nm"><b>{x.challenger.symbol} vs {x.leader.symbol}</b><small>#{x.challenger.rank} chasing #{x.leader.rank}</small></span>
              <span className="px num">{((1 - x.ratio) * 100).toFixed(2)}%<small className="muted">behind</small></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
