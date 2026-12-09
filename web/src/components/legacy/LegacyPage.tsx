import { TildaRuntime } from "@/components/course/TildaRuntime";
import { AboutBlock, SubscribeBlock } from "@/components/HomeBlocks";
import type { LegacyContent, TildaContent } from "@/lib/content";
import { LegacyRuntime } from "./LegacyRuntime";
import "@/components/course/landing.css";
import "./legacy.css";

/** Страница, перенесённая из админки действующего сайта как есть. */
export function LegacyPage({ content, slots }: { content: LegacyContent | TildaContent; slots?: Record<string, React.ReactNode> }) {
  if (content.kind === "tilda") {
    return (
      <>
        {content.shared.map((name) => (
          <link key={name} rel="stylesheet" href={`/vendor/tilda/${name}`} precedence="default" />
        ))}
        <style dangerouslySetInnerHTML={{ __html: content.css }} />
        <div id="allrecords" className="t-records" {...content.attrs}>
          {content.segments.map((segment, i) =>
            "html" in segment ? <div key={i} className="lv-chunk" dangerouslySetInnerHTML={{ __html: segment.html }} /> : null,
          )}
        </div>
        {content.extra?.includes("about") && <AboutBlock />}
        {content.extra?.includes("subscribe") && <SubscribeBlock />}
        <TildaRuntime key={content.title} libs={content.libs} tabs={content.tabs} />
      </>
    );
  }
  return (
    <>
      <link rel="stylesheet" href={`/vendor/legacy/${content.css}.css`} precedence="default" />
      <div className="lv-legacy" key={content.title} dangerouslySetInnerHTML={{ __html: content.html }} />
      <LegacyRuntime key={`runtime-${content.title}`} slots={slots} />
    </>
  );
}
