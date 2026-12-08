"use client";

import { createPortal } from "react-dom";
import type { ReactNode } from "react";

/** Keep overlays relative to the viewport, outside animated or scrolling page containers. */
export function ViewportPortal({ children }: { children: ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(children, document.body);
}
