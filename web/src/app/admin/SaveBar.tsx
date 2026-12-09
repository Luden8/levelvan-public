import type { SaveState } from "@/app/admin-actions";
import styles from "./admin.module.css";

export function SaveBar({ state, pending, dirty }: { state: SaveState; pending: boolean; dirty: boolean }) {
  return (
    <div className={styles.save}>
      <button type="submit" className="btn" disabled={pending}>
        {pending ? "Сохраняем…" : "Сохранить"}
      </button>
      <p role="status" className={state.ok ? undefined : styles.error}>
        {state.ok && dirty ? "Есть несохранённые изменения." : state.message}
      </p>
    </div>
  );
}
