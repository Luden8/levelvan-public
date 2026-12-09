"use client";

import { useState } from "react";
import styles from "@/app/account/account.module.css";

export function CopyLink({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  // Адрес сайта известен только в браузере.
  const full = typeof window === "undefined" ? path : location.origin + path;
  return (
    <div className={styles.share}>
      <input readOnly value={full} aria-label="Ваша ссылка для друга" onFocus={(e) => e.target.select()} suppressHydrationWarning />
      <button
        type="button"
        className="btn"
        onClick={async () => {
          await navigator.clipboard.writeText(location.origin + path).then(
            () => setCopied(true),
            () => setCopied(false),
          );
        }}
      >
        {copied ? "Скопировано" : "Скопировать"}
      </button>
    </div>
  );
}
