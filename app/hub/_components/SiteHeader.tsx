"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { LogoMark } from "./Icons";

export interface NavLink { label: string; href: string; external?: boolean }

/** Sticky Hub header: logo, main links, Sign In and the dominant Get Listed FREE button; a menu on small screens. */
export default function SiteHeader({ home, links, signIn, join }: { home: string; links: NavLink[]; signIn: string; join: string }) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const button = useRef<HTMLButtonElement>(null);

  // Escape closes the menu and returns focus to the button.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const close = () => setOpen(false);
  return (
    <header className="h2-header">
      <nav className="h2-nav" aria-label="Main">
        <Link href={home} className="h2-logo" data-testid="hub-home-link" onClick={close}>
          <LogoMark />
          <span>
            Revalor <em>Hub</em>
          </span>
        </Link>
        <div className="h2-links">
          {links.map((l) => (
            <Link key={l.label} href={l.href}>
              {l.label}
            </Link>
          ))}
        </div>
        <div className="h2-actions">
          <a href={signIn} className="h2-signin">
            Sign In
          </a>
          <Link href={join} className="h2-btn h2-btn-primary h2-join" data-testid="hub-cta-get-listed">
            Get Listed <strong>FREE</strong>
          </Link>
          <button
            ref={button}
            type="button"
            className="h2-menu-btn"
            aria-expanded={open}
            aria-controls={menuId}
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
          >
            <span aria-hidden className={`h2-burger${open ? " x" : ""}`} />
          </button>
        </div>
      </nav>
      <div id={menuId} className="h2-menu" hidden={!open}>
        {links.map((l) => (
          <Link key={l.label} href={l.href} onClick={close}>
            {l.label}
          </Link>
        ))}
        <a href={signIn}>Sign In</a>
        <Link href={join} className="h2-btn h2-btn-primary" onClick={close}>
          Get Listed FREE
        </Link>
      </div>
    </header>
  );
}
