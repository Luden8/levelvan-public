"use client";

import { openAuth, type AuthMode } from "./open";

type Props = { mode?: AuthMode; next?: string; className?: string; children: React.ReactNode };

export function AuthButton({ mode = "login", next, className, children }: Props) {
  return (
    <button type="button" className={className} onClick={() => openAuth(mode, next)}>
      {children}
    </button>
  );
}
