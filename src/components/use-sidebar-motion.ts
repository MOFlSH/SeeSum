"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { flushSync } from "react-dom";
import { motionOptions, prefersReducedMotion } from "@/lib/motion";

/** FLIP the changed positions in one frame, without animating layout or scaling text. */
export function useSidebarMotion(sidebarRef: RefObject<HTMLElement | null>) {
  const animations = useRef<Animation[]>([]);
  const clearRef = useRef<() => void>(() => {});

  useLayoutEffect(() => {
    const sidebar = sidebarRef.current;
    const shell = sidebar?.closest<HTMLElement>(".app-shell");
    const stop = () => {
      animations.current.forEach((animation) => animation.cancel());
      animations.current = [];
      if (shell) delete shell.dataset.sidebarMoving;
    };
    clearRef.current = stop;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    window.addEventListener("resize", stop);
    document.addEventListener("keydown", stop, true);
    reducedMotion.addEventListener("change", stop);
    return () => {
      stop();
      window.removeEventListener("resize", stop);
      document.removeEventListener("keydown", stop, true);
      reducedMotion.removeEventListener("change", stop);
    };
  }, [sidebarRef]);

  return (update: () => void, pointerInput: boolean) => {
    const sidebar = sidebarRef.current;
    const shell = sidebar?.closest<HTMLElement>(".app-shell");
    if (!sidebar || !shell || !pointerInput || prefersReducedMotion() || !window.matchMedia("(min-width: 768px)").matches) {
      clearRef.current();
      flushSync(update);
      return;
    }

    const surface = sidebar.querySelector<HTMLElement>(".sidebar-surface");
    const content = shell.querySelector<HTMLElement>(".main-area-container");
    const targets = [...sidebar.querySelectorAll<HTMLElement>(".nav-item, .command-trigger, .sidebar-collapse-toggle")];
    if (content) targets.push(content);
    // Read the current visual positions before cancelling an interrupted animation.
    const before = targets.map((element) => element.getBoundingClientRect());
    const clipBefore = surface ? getComputedStyle(surface).clipPath : "";
    clearRef.current();
    flushSync(update);

    const options = motionOptions(sidebar, "panel");
    const nextAnimations: Animation[] = [];
    targets.forEach((element, index) => {
      const after = element.getBoundingClientRect();
      const dx = before[index].left - after.left;
      const dy = before[index].top - after.top;
      if (dx || dy) nextAnimations.push(element.animate([
        { transform: `translate(${dx}px, ${dy}px)` },
        { transform: "translate(0, 0)" },
      ], options));
    });
    if (surface) nextAnimations.push(surface.animate([
      { clipPath: clipBefore },
      { clipPath: getComputedStyle(surface).clipPath },
    ], options));
    if (shell.dataset.sidebarCollapsed === "false") {
      sidebar.querySelectorAll<HTMLElement>(".brand, .nav-item-label, .nav-group-label, .command-trigger > span, .command-trigger > kbd").forEach((element) => {
        nextAnimations.push(element.animate([{ opacity: 0 }, { opacity: 1 }], motionOptions(sidebar, "selection")));
      });
    }
    animations.current = nextAnimations;
    shell.dataset.sidebarMoving = "true";
    void Promise.allSettled(nextAnimations.map((animation) => animation.finished)).then(() => {
      if (animations.current === nextAnimations) clearRef.current();
    });
  };
}
