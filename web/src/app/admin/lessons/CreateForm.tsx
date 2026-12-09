"use client";

import { createLesson } from "@/app/admin-actions";
import styles from "../admin.module.css";
import { useSave } from "../useSave";

export function CreateForm() {
  const { state, pending, onSubmit } = useSave(createLesson);
  return (
    <form className={styles.form} onSubmit={onSubmit}>
      <fieldset>
        <legend>Новый урок</legend>
        <label>
          Название
          <input name="title" required maxLength={200} />
        </label>
        <label>
          Адрес после /pcontent/
          <input name="path" required placeholder="socrates/intro" autoCapitalize="none" spellCheck={false} />
        </label>
        <div className={styles.save}>
          <button type="submit" className="btn" disabled={pending}>
            Создать черновик
          </button>
          <p role="status" className={styles.error}>
            {state.message}
          </p>
        </div>
      </fieldset>
    </form>
  );
}
