"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type MenuPosition = {
  x: number;
  y: number;
  alignRight: boolean;
  alignBottom: boolean;
};

const MENU_WIDTH = 176;
const MENU_HEIGHT = 190;
const LONG_PRESS_MS = 600;

export function useContextMenu() {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const touchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTouchTimer = useCallback(() => {
    if (touchTimerRef.current) {
      clearTimeout(touchTimerRef.current);
      touchTimerRef.current = null;
    }
  }, []);

  const openAt = useCallback((input: { id: string; currentTarget: EventTarget & Element; clientX: number; clientY: number }) => {
    const rect = input.currentTarget.getBoundingClientRect();
    setPosition({
      x: input.clientX - rect.left,
      y: input.clientY - rect.top,
      alignRight: input.clientX + MENU_WIDTH > window.innerWidth,
      alignBottom: input.clientY + MENU_HEIGHT > window.innerHeight
    });
    setActiveId(input.id);
  }, []);

  const onContextMenu = useCallback((event: React.MouseEvent, id: string) => {
    event.preventDefault();
    event.stopPropagation();
    openAt({ id, currentTarget: event.currentTarget, clientX: event.clientX, clientY: event.clientY });
  }, [openAt]);

  /** 悬停 / 聚焦时出现的 kebab：以按钮位置为锚点打开同一套菜单。 */
  const onTrigger = useCallback((event: React.MouseEvent, id: string) => {
    event.preventDefault();
    event.stopPropagation();
    const trigger = event.currentTarget as Element;
    const card = trigger.closest(".asset-card") ?? trigger;
    const cardRect = card.getBoundingClientRect();
    const rect = trigger.getBoundingClientRect();
    setPosition({
      x: rect.right - cardRect.left,
      y: rect.bottom - cardRect.top + 6,
      alignRight: true,
      alignBottom: rect.bottom + MENU_HEIGHT > window.innerHeight
    });
    setActiveId(id);
  }, []);

  const onTouchStart = useCallback((event: React.TouchEvent, id: string) => {
    const touch = event.touches[0];
    if (!touch) return;
    const currentTarget = event.currentTarget;
    clearTouchTimer();
    touchTimerRef.current = setTimeout(() => {
      event.preventDefault();
      openAt({ id, currentTarget, clientX: touch.clientX, clientY: touch.clientY });
    }, LONG_PRESS_MS);
  }, [clearTouchTimer, openAt]);

  const close = useCallback(() => {
    setActiveId(null);
    setPosition(null);
  }, []);

  useEffect(() => {
    window.addEventListener("click", close);
    return () => {
      clearTouchTimer();
      window.removeEventListener("click", close);
    };
  }, [clearTouchTimer, close]);

  return {
    activeId,
    position,
    close,
    onContextMenu,
    onTrigger,
    onTouchStart,
    onTouchMove: clearTouchTimer,
    onTouchEnd: clearTouchTimer
  };
}
