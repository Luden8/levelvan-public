/* eslint-disable @next/next/no-img-element */
import { brand } from "@/config/brand";
import type { CourseDetail } from "@/lib/api";
import styles from "./Bloggers.module.css";

export function Bloggers({ course }: { course: CourseDetail }) {
  const subject = encodeURIComponent(`Расскажу о курсе «${course.title}»`);
  return (
    <section className={styles.bloggers}>
      <figure>
        {course.image && <img src={course.image} alt="" width={260} height={260} loading="lazy" />}
        <figcaption>{course.title}</figcaption>
      </figure>
      <div>
        <h2>Блогерам</h2>
        <p>
          Хотите поделиться курсом <b>«{course.title}»</b> со своей аудиторией — берите любые материалы и изображения с
          этой страницы.
        </p>
        <p>
          Если у вашего блога больше <b>3 000 подписчиков</b>, мы готовы подарить один из <b>30 бесплатных доступов к курсу</b> —
          чтобы вы прошли его и написали свой честный отзыв.
        </p>
        <p>Расскажите нам, почему эта тема близка вашим читателям.</p>
        <a href={`mailto:${brand.email}?subject=${subject}`}>Написать нам</a>
      </div>
    </section>
  );
}
