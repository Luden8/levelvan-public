import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BuiltPage } from "@/components/builder/BuiltPage";
import { CourseGrid } from "@/components/CourseCard";
import { LegacyPage } from "@/components/legacy/LegacyPage";
import { RecordingBuy } from "@/components/legacy/RecordingBuy";
import { loadCourse, ProductPage } from "@/components/ProductPage";
import { publishedDoc } from "@/lib/builder/published";
import { readContent } from "@/lib/content";

export async function generateMetadata({ params }: PageProps<"/lectures/show/[id]">): Promise<Metadata> {
  const course = await loadCourse(`lecture-${(await params).id}`);
  return course ? { title: course.title, description: course.description } : {};
}

export default async function Page({ params }: PageProps<"/lectures/show/[id]">) {
  const { id } = await params;
  const slug = `lecture-${id}`;
  const [course, content] = await Promise.all([loadCourse(slug), readContent(`lectures/show/${id}`)]);
  if (!course) notFound();
  const built = await publishedDoc(slug);
  if (built) return <BuiltPage course={course} doc={built} />;
  if (!content) return <ProductPage slug={slug} />;
  const related = (
    <div className="container section">
      <CourseGrid courses={course.related} />
    </div>
  );
  return <LegacyPage content={content} slots={{ buy: <RecordingBuy course={course} />, related }} />;
}
