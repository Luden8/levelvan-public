"use client";

import { useEffect, useRef } from "react";
import styles from "./Dialog.module.css";

type Props = { label: string; className?: string; onClose: () => void; children: React.ReactNode };

/** Модальное окно на <dialog>: фокус и Esc браузер берёт на себя. */
export function Dialog({ label, className = "", onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={`${styles.dialog} ${className}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // щелчок по фону приходит на сам dialog, а не на его содержимое
      onClick={(event) => event.target === ref.current && onClose()}
    >
      {children}
    </dialog>
  );
}
