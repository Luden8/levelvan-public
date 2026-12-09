"use client";

import Form from "next/form";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { SearchIcon } from "@/components/icons";
import { Dialog } from "./Dialog";
import { SEARCH_EVENT } from "./open";
import styles from "./SearchModal.module.css";

export function SearchModal() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const params = useSearchParams();

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(SEARCH_EVENT, show);
    return () => window.removeEventListener(SEARCH_EVENT, show);
  }, []);
  // переход на результаты закрывает окно
  useEffect(() => setOpen(false), [pathname, params]);

  if (!open) return null;
  return (
    <Dialog label="Поиск" className={styles.search} onClose={() => setOpen(false)}>
      <Form action="/search" role="search">
        <SearchIcon size={20} />
        <input type="search" name="query" required autoFocus placeholder="Поиск" aria-label="Поиск" />
        <button type="submit">Найти</button>
      </Form>
    </Dialog>
  );
}
