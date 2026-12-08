"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

export function RefreshIndicator() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [show, setShow] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (isPending) {
      if (timerRef.current) clearTimeout(timerRef.current);
      setShow(true);
    } else if (show) {
      timerRef.current = setTimeout(() => setShow(false), 300);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [isPending, show]);

  useEffect(() => {
    startTransition(() => {});
  }, [pathname, searchParams, startTransition]);

  if (!show) return null;

  return <div className="seesum-refresh-indicator" aria-hidden="true" />;
}
