"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { motionOptions, prefersReducedMotion } from "@/lib/motion";

type Position = { x: number; y: number; width: number; height: number };
const selectedSelector = ':scope > [aria-selected="true"], :scope > [aria-pressed="true"], :scope > .active';

/** Moves only the shared background; labels and focus targets keep their natural size. */
export function useSlidingIndicator(containerRef: RefObject<HTMLElement | null>, selector = selectedSelector) {
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const syncRef = useRef<(animate: boolean) => void>(() => {});

  useLayoutEffect(() => {
    const container = containerRef.current;
    const indicator = indicatorRef.current;
    if (!container || !indicator) return;

    let previous: Position | null = null;
    let animation: Animation | undefined;
    let pointerInput = true;
    let disposed = false;
    const resizeObserver = new ResizeObserver(() => sync(false));
    let observedTarget: HTMLElement | null = null;

    function sync(animate: boolean) {
      if (disposed || !container || !indicator) return;
      const target = container.querySelector<HTMLElement>(selector);
      if (observedTarget !== target) {
        if (observedTarget) resizeObserver.unobserve(observedTarget);
        if (target) resizeObserver.observe(target);
        observedTarget = target;
      }
      if (!target || target.getClientRects().length === 0) {
        animation?.cancel();
        indicator.style.opacity = "0";
        previous = null;
        return;
      }

      // Offset geometry ignores any simultaneous sidebar transforms and works inside scrollers.
      let x = 0;
      let y = 0;
      let ancestor: HTMLElement | null = target;
      while (ancestor && ancestor !== container) {
        x += ancestor.offsetLeft;
        y += ancestor.offsetTop;
        ancestor = ancestor.offsetParent as HTMLElement | null;
      }
      const next = { x, y, width: target.offsetWidth, height: target.offsetHeight };
      if (previous && Object.keys(next).every((key) => next[key as keyof Position] === previous![key as keyof Position])) return;

      const style = getComputedStyle(indicator);
      const transform = new DOMMatrixReadOnly(style.transform);
      const current = {
        x: transform.m41, y: transform.m42,
        width: indicator.offsetWidth * transform.a,
        height: indicator.offsetHeight * transform.d,
      };
      animation?.cancel();
      indicator.style.width = `${next.width}px`;
      indicator.style.height = `${next.height}px`;
      indicator.style.borderRadius = getComputedStyle(target).borderRadius;
      indicator.style.transform = `translate(${x}px, ${y}px)`;
      indicator.style.opacity = "1";
      container.dataset.motionReady = "true";

      if (previous && animate && pointerInput && !prefersReducedMotion()) {
        animation = indicator.animate([
          { transform: `translate(${current.x}px, ${current.y}px) scale(${current.width / next.width}, ${current.height / next.height})` },
          { transform: `translate(${x}px, ${y}px) scale(1, 1)` },
        ], motionOptions(container, "selection"));
      }
      previous = next;
    }

    const pointer = () => { pointerInput = true; };
    const keyboard = () => {
      pointerInput = false;
      animation?.cancel();
    };
    const settle = () => {
      animation?.cancel();
      previous = null;
      sync(false);
    };
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    syncRef.current = sync;
    sync(false);
    resizeObserver.observe(container);
    // Navigation can finish after the input event, so retain its input method until the next input.
    document.addEventListener("pointerdown", pointer, true);
    document.addEventListener("keydown", keyboard, true);
    reducedMotion.addEventListener("change", settle);
    void document.fonts.ready.then(() => { if (!disposed) sync(false); });
    return () => {
      disposed = true;
      syncRef.current = () => {};
      animation?.cancel();
      resizeObserver.disconnect();
      document.removeEventListener("pointerdown", pointer, true);
      document.removeEventListener("keydown", keyboard, true);
      reducedMotion.removeEventListener("change", settle);
      delete container.dataset.motionReady;
    };
  }, [containerRef, selector]);

  useLayoutEffect(() => { syncRef.current(true); });
  return indicatorRef;
}
