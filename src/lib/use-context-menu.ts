"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

export type ContextMenuPosition = {
  left: number;
  top: number;
};

type AnchorRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

type TriggerRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type ContextMenuAnchor =
  | { id: string; mode: "trigger"; anchorRect: AnchorRect; triggerRect: TriggerRect }
  | { id: string; mode: "pointer"; anchorRect: AnchorRect; point: { x: number; y: number } };

export type ContextMenuViewport = { width: number; height: number };

export const CONTEXT_MENU_WIDTH = 176;

const MENU_FALLBACK_HEIGHT = 190;
const VIEWPORT_PADDING = 12;
const TRIGGER_GAP = 6;
const LONG_PRESS_MS = 600;
const ANCHOR_SELECTOR = "[data-context-menu-anchor], .asset-card";

function clampToViewport(offset: number, origin: number, size: number, viewportSize: number) {
  const target = origin + offset;
  const max = Math.max(VIEWPORT_PADDING, viewportSize - VIEWPORT_PADDING - size);
  return Math.min(Math.max(target, VIEWPORT_PADDING), max) - origin;
}

/**
 * 菜单坐标是相对锚点卡片（position: relative）的偏移。
 * kebab 触发的菜单右缘对齐按钮右缘，向下展开，空间不足时翻到按钮上方；
 * 右键 / 长按触发的菜单以指针位置为基准。两种情况都收进视口内。
 */
export function resolveContextMenuPosition(
  anchor: ContextMenuAnchor,
  menuHeight: number,
  viewport: ContextMenuViewport
): ContextMenuPosition {
  const { anchorRect } = anchor;
  let left: number;
  let top: number;

  if (anchor.mode === "pointer") {
    const relX = anchor.point.x - anchorRect.left;
    const relY = anchor.point.y - anchorRect.top;
    left = anchor.point.x + CONTEXT_MENU_WIDTH + VIEWPORT_PADDING > viewport.width
      ? relX - CONTEXT_MENU_WIDTH
      : relX;
    top = anchor.point.y + menuHeight + VIEWPORT_PADDING > viewport.height
      ? relY - menuHeight
      : relY;
  } else {
    const { triggerRect } = anchor;
    left = triggerRect.right - anchorRect.left - CONTEXT_MENU_WIDTH;
    top = triggerRect.bottom - anchorRect.top + TRIGGER_GAP;
    if (triggerRect.bottom + TRIGGER_GAP + menuHeight + VIEWPORT_PADDING > viewport.height) {
      top = triggerRect.top - anchorRect.top - TRIGGER_GAP - menuHeight;
    }
  }

  return {
    left: clampToViewport(left, anchorRect.left, CONTEXT_MENU_WIDTH, viewport.width),
    top: clampToViewport(top, anchorRect.top, menuHeight, viewport.height)
  };
}

function toAnchorRect(element: Element): AnchorRect {
  const rect = element.getBoundingClientRect();
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

/** 菜单渲染在卡片内部，必须以卡片而不是按钮为锚点，否则会偏到卡片外面。 */
function resolveAnchorElement(trigger: Element): Element {
  return trigger.closest(ANCHOR_SELECTOR) ?? trigger;
}

export function useContextMenu() {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<ContextMenuAnchor | null>(null);
  const [menuHeight, setMenuHeight] = useState(MENU_FALLBACK_HEIGHT);
  const touchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuElRef = useRef<HTMLDivElement | null>(null);

  const menuRef = useCallback((node: HTMLDivElement | null) => {
    menuElRef.current = node;
  }, []);

  const clearTouchTimer = useCallback(() => {
    if (touchTimerRef.current) {
      clearTimeout(touchTimerRef.current);
      touchTimerRef.current = null;
    }
  }, []);

  const openAt = useCallback((input: { id: string; currentTarget: EventTarget & Element; clientX: number; clientY: number }) => {
    const anchorElement = resolveAnchorElement(input.currentTarget);
    setAnchor({
      id: input.id,
      mode: "pointer",
      anchorRect: toAnchorRect(anchorElement),
      point: { x: input.clientX, y: input.clientY }
    });
    setActiveId(input.id);
  }, []);

  const onContextMenu = useCallback((event: React.MouseEvent, id: string) => {
    event.preventDefault();
    event.stopPropagation();
    openAt({ id, currentTarget: event.currentTarget, clientX: event.clientX, clientY: event.clientY });
  }, [openAt]);

  /** 悬停 / 聚焦时出现的 kebab：菜单右缘对齐按钮右缘，向下展开。 */
  const onTrigger = useCallback((event: React.MouseEvent, id: string) => {
    event.preventDefault();
    event.stopPropagation();
    const trigger = event.currentTarget as Element;
    const anchorElement = resolveAnchorElement(trigger);
    const rect = trigger.getBoundingClientRect();
    setAnchor({
      id,
      mode: "trigger",
      anchorRect: toAnchorRect(anchorElement),
      triggerRect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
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
    setAnchor(null);
  }, []);

  // 菜单挂载后按真实高度重算一次，避免用估算高度判断向上翻转。
  // useLayoutEffect 的更新在绘制前完成，不会出现先错位再跳动。
  useLayoutEffect(() => {
    if (!activeId) return;
    const node = menuElRef.current;
    if (!node) return;
    const { height } = node.getBoundingClientRect();
    if (height <= 0) return;
    setMenuHeight((current) => (Math.abs(current - height) < 0.5 ? current : height));
  }, [activeId]);

  const position = useMemo(() => {
    if (!anchor) return null;
    return resolveContextMenuPosition(anchor, menuHeight, {
      width: window.innerWidth,
      height: window.innerHeight
    });
  }, [anchor, menuHeight]);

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
    menuRef,
    close,
    onContextMenu,
    onTrigger,
    onTouchStart,
    onTouchMove: clearTouchTimer,
    onTouchEnd: clearTouchTimer
  };
}