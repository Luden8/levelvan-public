// Ширины редактора: что действует на каждой и как выглядит правка стиля.
import type { Node, Style } from "@/lib/builder/types";

export type Width = "style" | "tablet" | "phone";
/** null убирает своё значение. */
export type Changes = { [K in keyof Style]?: Style[K] | null };

/** Узкая ширина наследует от широкой. */
export const effective = (node: Node, width: Width): Style => ({
  ...node.style,
  ...(width !== "style" ? node.tablet : {}),
  ...(width === "phone" ? node.phone : {}),
});
