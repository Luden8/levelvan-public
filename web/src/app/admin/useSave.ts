"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import type { SaveState } from "@/app/admin-actions";

/**
 * Отправка формы без `action`: React после него очищает поля, и при ошибке
 * набранное пропало бы. `dirty` предупреждает о несохранённом при уходе со страницы.
 */
export function useSave(action: (state: SaveState, form: FormData) => Promise<SaveState>) {
  const [state, submit, pending] = useActionState(action, { ok: false, message: "" });
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (state.ok) setDirty(false);
  }, [state]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return {
    state,
    pending,
    dirty,
    touch: () => setDirty(true),
    onSubmit(event: React.FormEvent<HTMLFormElement>) {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      startTransition(() => submit(data));
    },
  };
}
