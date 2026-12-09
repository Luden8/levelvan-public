// Что из черновика нужно экрану редактора.
import { createHash } from "node:crypto";
import type { Draft, Message } from "./store";
import type { PageDoc } from "./types";

export type DraftView = { doc: PageDoc; chat: Message[]; canUndo: boolean; canRedo: boolean; stamp: string; empty: boolean };

/** Отпечаток документа: по нему видно, изменилось ли что-то. */
export const stampOf = (doc: PageDoc) => createHash("sha1").update(JSON.stringify(doc)).digest("hex");

export function draftView(draft: Draft): DraftView {
  const { doc } = draft.versions[draft.current];
  return {
    doc,
    chat: draft.chat,
    canUndo: draft.current > 0,
    canRedo: draft.current < draft.versions.length - 1,
    stamp: stampOf(doc),
    empty: !doc.sections.length,
  };
}
