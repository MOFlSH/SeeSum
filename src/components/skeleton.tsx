"use client";

import { type CSSProperties } from "react";

type SkeletonProps = {
  className?: string;
  style?: CSSProperties;
};

export function Skeleton({ className = "", style }: SkeletonProps) {
  return <div className={`seesum-skeleton ${className}`} style={style} />;
}
