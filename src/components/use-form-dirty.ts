"use client";

import { useCallback, useEffect, useRef } from "react";
import type { RefObject } from "react";

function serialize(form: HTMLFormElement) {
  const entries: Array<[string, string]> = [];
  for (const [name, value] of new FormData(form).entries()) {
    entries.push([name, typeof value === "string" ? value : value.name]);
  }
  return JSON.stringify(entries);
}

/**
 * 以打开弹层时的表单快照判断是否有未保存修改。
 * 覆盖文本、日期（hidden input）、下拉（hidden input）与勾选项。
 */
export function useFormDirty(formRef: RefObject<HTMLFormElement | null>) {
  const initialSnapshot = useRef<string | null>(null);

  useEffect(() => {
    if (!formRef.current || initialSnapshot.current !== null) return;
    initialSnapshot.current = serialize(formRef.current);
  }, [formRef]);

  return useCallback(() => {
    const form = formRef.current;
    if (!form || initialSnapshot.current === null) return false;
    return serialize(form) !== initialSnapshot.current;
  }, [formRef]);
}