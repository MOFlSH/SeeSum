"use client";

import { Children, cloneElement, isValidElement, useRef, type HTMLAttributes, type ReactNode } from "react";
import { useSlidingIndicator } from "@/components/use-sliding-indicator";

type SlidingPillsProps = HTMLAttributes<HTMLElement> & {
  as?: "div" | "nav";
  tone?: "surface" | "accent" | "solid";
};

export function SlidingPills({ as: Tag = "div", tone = "surface", className = "", children, ...props }: SlidingPillsProps) {
  const ref = useRef<HTMLDivElement>(null);
  const indicatorRef = useSlidingIndicator(ref);
  return (
    <Tag {...props} ref={ref} className={`moving-pills ${className}`} data-pill-tone={tone}>
      <span ref={indicatorRef} className="moving-pill-indicator" aria-hidden="true" />
      {Children.map(children, (child) => {
        if (!isValidElement<{ children?: ReactNode }>(child) || child.type !== "button") return child;
        return cloneElement(child, undefined,
          <span className="moving-pill-content" style={{ display: "inline-flex" }}>{child.props.children}</span>);
      })}
    </Tag>
  );
}

