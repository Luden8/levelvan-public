import type { BeltView } from "@/lib/api";
import { CourseGrid } from "./CourseCard";
import styles from "./Belt.module.css";

/** row — на телефоне подборка листается вбок, а не идёт столбиком. */
export function Belt({ belt, id, level = "h2", row = false }: { belt: BeltView; id?: string; level?: "h2" | "h3"; row?: boolean }) {
  const Heading = level;
  return (
    <section id={id} className={`container ${styles.belt} ${row ? styles.row : ""}`} data-belt={belt.category?.slug ?? ""}>
      {belt.title && (
        <Heading className={belt.category ? styles.topic : styles.title} style={belt.category ? { color: belt.category.color } : undefined}>
          {belt.title}
        </Heading>
      )}
      <CourseGrid courses={belt.courses} />
    </section>
  );
}
