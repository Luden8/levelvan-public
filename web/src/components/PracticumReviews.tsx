import { AuthButton } from "@/components/modals/AuthButton";
import type { MemberReview } from "@/lib/api";
import { date } from "@/lib/format";
import { getUser, must } from "@/lib/session";
import { ReviewForm } from "./ReviewForm";

/** Отзывы наших пользователей под перенесённой страницей практикума. */
export async function PracticumReviews({ slug }: { slug: string }) {
  const subject = `edu:${slug}`;
  const query = `subject=${encodeURIComponent(subject)}`;
  const user = await getUser();
  const [published, mine] = await Promise.all([
    must<{ items: MemberReview[] }>(`/api/v1/reviews?${query}`),
    user ? must<{ items: MemberReview[] }>(`/api/v1/me/reviews?${query}`) : null,
  ]);
  return (
    <section className="container section">
      {published.items.map((r) => (
        <figure key={r.id}>
          <figcaption>
            <b>{r.author}</b> · {"★".repeat(r.rating)} · {date(r.createdAt)}
          </figcaption>
          <p>{r.text}</p>
        </figure>
      ))}
      {user ? (
        <ReviewForm subject={subject} lecture={0} title="Ваш отзыв о практикуме" mine={mine?.items[0]} />
      ) : (
        <p>
          <AuthButton next={`/edu/${slug}`}>Войдите</AuthButton>, чтобы оставить отзыв о практикуме.
        </p>
      )}
    </section>
  );
}
