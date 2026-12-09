// Опубликованная страница из конструктора на адресе курса.
import { getPromo, type CourseDetail } from "@/lib/api";
import type { Node, PageDoc } from "@/lib/builder/types";
import { children } from "@/lib/builder/validate";
import { PageView } from "./PageView";

const hasHeading = (nodes: Node[]): boolean => nodes.some((node) => (node.type === "text" && node.tag === "h1") || hasHeading(children(node)));

export async function BuiltPage({ course, doc }: { course: CourseDetail; doc: PageDoc }) {
  return (
    <>
      {!hasHeading(doc.sections) && <h1 className="sr-only">{course.title}</h1>}
      <PageView doc={doc} course={course} promo={await getPromo()} />
    </>
  );
}
