import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { BuiltPage } from "@/components/builder/BuiltPage";
import { CourseLanding } from "@/components/course/CourseLanding";
import { loadCourse, ProductPage } from "@/components/ProductPage";
import { publishedDoc } from "@/lib/builder/published";
import { readLanding } from "@/lib/landing";

export async function generateMetadata({ params }: PageProps<"/courses/[slug]">): Promise<Metadata> {
  const course = await loadCourse((await params).slug);
  return course ? { title: course.title, description: course.description } : {};
}

export default async function Page({ params }: PageProps<"/courses/[slug]">) {
  const { slug } = await params;
  const [course, landing] = await Promise.all([loadCourse(slug), readLanding(slug)]);
  if (!course) {
    // logiccourse2 — поток курса logiccourse: на действующем сайте оба адреса отдают
    // одну страницу. Такие ссылки стоят в уроках и в поиске.
    const base = slug.replace(/\d+$/, "");
    if (base && base !== slug && (await loadCourse(base))) permanentRedirect(`/courses/${base}`);
    notFound();
  }
  // Опубликованное в конструкторе заменяет прежнюю страницу; сняли — прежняя вернулась.
  const built = await publishedDoc(slug);
  if (built) return <BuiltPage course={course} doc={built} />;
  return landing ? <CourseLanding course={course} landing={landing} /> : <ProductPage slug={slug} />;
}
