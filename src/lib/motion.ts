/** Shared CSS tokens also drive programmatic, interruptible animations. */
export function motionOptions(element: HTMLElement, kind: "selection" | "panel"): KeyframeAnimationOptions {
  const style = getComputedStyle(element);
  return {
    duration: parseFloat(style.getPropertyValue(`--motion-${kind}-duration`)),
    easing: style.getPropertyValue("--motion-ease-out").trim(),
  };
}

export function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
