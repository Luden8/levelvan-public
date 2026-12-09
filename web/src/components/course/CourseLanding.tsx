import { getPromo, type CourseDetail } from "@/lib/api";
import type { Landing, Slot } from "@/lib/landing";
import { AllReviews } from "./AllReviews";
import { Bloggers } from "./Bloggers";
import { Bundle } from "./Bundle";
import { Enroll } from "./Enroll";
import { Faq } from "./Faq";
import { Program } from "./Program";
import { ReviewSlider } from "./ReviewSlider";
import { Stats } from "./Stats";
import { TildaRuntime } from "./TildaRuntime";
import "./landing.css";

/** Страница курса: уникальные блоки Tilda, а между ними общие части на данных из API. */
export async function CourseLanding({ course, landing }: { course: CourseDetail; landing: Landing }) {
  const promo = await getPromo();
  const featured = course.reviews.filter((review) => review.featured);

  const slot = (name: Slot, theme: string) => {
    switch (name) {
      case "course_stats_app":
        return <Stats course={course} />;
      case "review_slider_app":
        return course.lecturer && <ReviewSlider reviews={featured} lecturer={course.lecturer} />;
      case "course-program":
        return <Program course={course} dark={theme === "dark"} />;
      case "how_course_works_app":
        return <Bloggers course={course} />;
      case "enroll_course_app":
        return (
          <>
            <Enroll slug={course.slug} title={course.title} tariffs={course.tariffs} />
            <Bundle courses={course.bundle} promo={promo} />
          </>
        );
    }
  };
  const has = (name: Slot) => landing.segments.some((s) => "slot" in s && s.slot === name);
  // Где в лендинге нет места под «Блогерам», их приложение ставило блок перед тарифами.
  const addBloggers = (name: string) => name === "enroll_course_app" && !has("how_course_works_app");

  return (
    <>
      <h1 className="sr-only">{course.title}</h1>
      {landing.shared.map((name) => (
        <link key={name} rel="stylesheet" href={`/vendor/tilda/${name}`} precedence="default" />
      ))}
      <style dangerouslySetInnerHTML={{ __html: landing.css }} />
      <div id="allrecords" className="t-records" {...landing.attrs}>
        {landing.segments.map((segment, i) =>
          "html" in segment ? (
            <div key={i} className="lv-chunk" dangerouslySetInnerHTML={{ __html: segment.html }} />
          ) : (
            <div key={i} className="lv-chunk">
              {addBloggers(segment.slot) && <Bloggers course={course} />}
              {segment.slot === "faq" ? <Faq items={segment.items} /> : slot(segment.slot, segment.theme)}
            </div>
          ),
        )}
      </div>
      {!has("review_slider_app") && course.lecturer && <ReviewSlider reviews={featured} lecturer={course.lecturer} />}
      <AllReviews reviews={course.reviews.filter((review) => !review.featured)} />
      <TildaRuntime key={course.slug} libs={landing.libs} />
    </>
  );
}
