"use client";

import { useEffect, useRef } from "react";
import { mountLesson } from "./runtime";

/** Готовая разметка урока и её поведение. React внутрь не заглядывает. */
export function Article({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => mountLesson(ref.current!), [html]);
  return <div ref={ref} className="mx" data-mx-article dangerouslySetInnerHTML={{ __html: html }} />;
}
