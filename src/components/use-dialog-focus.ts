"use client";

import { useEffect, useRef } from "react";
import type { RefObject } from "react";

const focusableSelector = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type=hidden])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])"
].join(",");

type Options = {
  onClose: () => void;
  /** 弹层由菜单项等会卸载的元素打开时，显式指定关闭后要恢复焦点的触发按钮。 */
  returnFocus?: RefObject<HTMLElement | null>;
};

/** 为抽屉保留触发焦点，并让 Escape/Tab 始终在当前弹层内工作。 */
export function useDialogFocus<T extends HTMLElement>({ onClose, returnFocus }: Options) {
  const dialogRef = useRef<T | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const activeDialog = dialog;

    const preferredFocus = returnFocus?.current;
    const previousFocus = preferredFocus?.isConnected
      ? preferredFocus
      : document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : null;
    const getFocusable = () => Array.from(activeDialog.querySelectorAll<HTMLElement>(focusableSelector));
    const initialFocus = window.setTimeout(() => {
      const target = activeDialog.querySelector<HTMLElement>("[data-dialog-autofocus]") ?? getFocusable()[0];
      target?.focus();
    }, 0);

    function handleKeyDown(event: KeyboardEvent) {
      // DatePicker and CustomSelect close their own popover first.
      if (event.defaultPrevented) return;

      // 嵌套的确认框自己管理焦点；底层抽屉暂停 Tab/Esc 约束。
      const target = event.target;
      if (target instanceof Element) {
        const layer = target.closest("[data-dialog-layer]");
        if (layer && layer !== activeDialog) return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== "Tab") return;
      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement;
      if (event.shiftKey) {
        if (current === first || !activeDialog.contains(current)) {
          event.preventDefault();
          last.focus();
        }
      } else if (current === last || !activeDialog.contains(current)) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(initialFocus);
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  return dialogRef;
}
