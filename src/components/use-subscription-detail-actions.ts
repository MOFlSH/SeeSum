"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { SubscriptionBillDTO } from "@/lib/subscription-service";
import { subscriptionTabFromHash, subscriptionTabHash, type SubscriptionDetailTab } from "@/lib/detail-tabs";

type Options = {
  subscriptionId: string;
  statusLabels: Record<string, string>;
};

type CoverUrlValidation = { url: string; error?: never } | { error: string; url?: never };

async function responseError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null) as { error?: unknown } | null;
  return typeof body?.error === "string" && body.error.trim() ? body.error : fallback;
}

export function validateCoverUrl(value: string): CoverUrlValidation {
  const url = value.trim();
  if (!url) return { error: "请输入图片 URL。" };
  if (!/^https?:\/\//i.test(url)) return { error: "URL 需要以 http:// 或 https:// 开头。" };
  return { url };
}

export function useSubscriptionDetailActions({ subscriptionId, statusLabels }: Options) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [activeTab, setActiveTabState] = useState<SubscriptionDetailTab>("overview");
  const [editingSub, setEditingSub] = useState(false);
  const [billDrawerOpen, setBillDrawerOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<SubscriptionBillDTO | null>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [urlDrawerOpen, setUrlDrawerOpen] = useState(false);
  const [coverUrl, setCoverUrl] = useState("");
  const [urlError, setUrlError] = useState("");
  const [busy, setBusy] = useState(false);
  const [deletingSubscription, setDeletingSubscription] = useState(false);
  const [billDeleteTarget, setBillDeleteTarget] = useState<SubscriptionBillDTO | null>(null);
  const [deletingBill, setDeletingBill] = useState(false);

  useEffect(() => {
    document.body.dataset.seesumSection = "subscriptions";
    window.dispatchEvent(new Event("seesum-section-change"));
    return () => {
      if (document.body.dataset.seesumSection === "subscriptions") {
        delete document.body.dataset.seesumSection;
      }
      window.dispatchEvent(new Event("seesum-section-change"));
    };
  }, []);

  useEffect(() => {
    const syncTabFromLocation = () => setActiveTabState(subscriptionTabFromHash(window.location.hash));
    syncTabFromLocation();
    window.addEventListener("hashchange", syncTabFromLocation);
    window.addEventListener("popstate", syncTabFromLocation);
    return () => {
      window.removeEventListener("hashchange", syncTabFromLocation);
      window.removeEventListener("popstate", syncTabFromLocation);
    };
  }, []);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setMoreMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  function showToast(message: string) {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(""), 2000);
  }

  async function updateStatus(newStatus: string) {
    setMoreMenuOpen(false);
    try {
      const res = await fetch(`/api/subscriptions/${subscriptionId}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(newStatus === "cancelled" ? { renewalMode: "stop" } : { status: newStatus })
      });
      if (!res.ok) throw new Error("更新状态失败");
      showToast(newStatus === "cancelled" ? "已设置不再续费，现有权益保留" : `SeeSum 记录已更新为：${statusLabels[newStatus]}`);
      router.refresh();
    } catch (error: unknown) {
      showToast(error instanceof Error ? error.message : "更新状态失败");
    }
  }

  async function deleteSubscription() {
    if (deletingSubscription) return;
    setDeletingSubscription(true);
    try {
      const res = await fetch(`/api/subscriptions/${subscriptionId}`, { method: "DELETE" });
      if (!res.ok) throw new Error(await responseError(res, "移入回收站失败，请重试"));
      setDeleteOpen(false);
      showToast("订阅服务已移至回收站");
      router.push("/subscriptions");
      router.refresh();
    } catch (error: unknown) {
      showToast(error instanceof Error ? error.message : "移入回收站失败，请重试");
    } finally {
      setDeletingSubscription(false);
    }
  }

  async function uploadFile(file: File) {
    setUploading(true);
    try {
      const data = new FormData();
      data.append("assetId", subscriptionId);
      data.append("purpose", "attachment");
      data.append("file", file);

      const res = await fetch("/api/upload", { method: "POST", body: data });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error ?? "上传失败");
      }
      showToast("附件上传成功");
      router.refresh();
    } catch (error: unknown) {
      showToast(error instanceof Error ? error.message : "上传失败");
    } finally {
      setUploading(false);
    }
  }

  async function uploadCover(file: File) {
    if (!file.type.startsWith("image/")) {
      showToast("订阅图标需要上传图片");
      return;
    }
    setBusy(true);
    try {
      const data = new FormData();
      data.append("assetId", subscriptionId);
      data.append("purpose", "cover");
      data.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: data });
      const result = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(typeof result?.error === "string" ? result.error : "上传失败");
      }
      const coverImage = result?.thumbnailPath ?? result?.originalPath;
      if (!coverImage) {
        throw new Error("上传成功但未返回图标路径，请刷新后重试");
      }
      const coverResponse = await fetch(`/api/assets/${subscriptionId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "cover", coverImage })
      });
      if (!coverResponse.ok) {
        throw new Error(await responseError(coverResponse, "图标关联失败，请重试"));
      }
      showToast("订阅图标已更新");
      router.refresh();
    } catch (error: unknown) {
      showToast(error instanceof Error ? error.message : "上传失败");
    } finally {
      setBusy(false);
    }
  }

  async function uploadCoverFromUrl(value: string) {
    const validated = validateCoverUrl(value);
    if (validated.error) {
      setUrlError(validated.error);
      return;
    }
    const nextUrl = validated.url;
    if (!nextUrl) return;
    setBusy(true);
    setUrlError("");
    try {
      const data = new FormData();
      data.append("assetId", subscriptionId);
      data.append("purpose", "cover");
      data.append("url", nextUrl);
      const res = await fetch("/api/upload", { method: "POST", body: data });
      const cover = await res.json().catch(() => null);
      if (!res.ok) {
        setUrlError(typeof cover?.error === "string" ? cover.error : "无法从 URL 上传图标。");
        return;
      }
      const coverImage = cover?.thumbnailPath ?? cover?.originalPath;
      if (!coverImage) {
        setUrlError("上传成功但未返回图标路径，请刷新后重试。");
        return;
      }
      const coverResponse = await fetch(`/api/assets/${subscriptionId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "cover", coverImage })
      });
      if (!coverResponse.ok) {
        throw new Error(await responseError(coverResponse, "图标关联失败，请重试"));
      }
      setUrlDrawerOpen(false);
      setCoverUrl("");
      showToast("URL 图标已更新");
      router.refresh();
    } catch (error: unknown) {
      setUrlError(error instanceof Error ? error.message : "无法从 URL 上传图标，请重试。");
    } finally {
      setBusy(false);
    }
  }

  function requestDeleteBill(bill: SubscriptionBillDTO) {
    if (!deletingBill) setBillDeleteTarget(bill);
  }

  function cancelDeleteBill() {
    if (!deletingBill) setBillDeleteTarget(null);
  }

  async function confirmDeleteBill() {
    const bill = billDeleteTarget;
    if (!bill || deletingBill) return;
    setDeletingBill(true);
    try {
      const res = await fetch(`/api/subscriptions/${subscriptionId}/bills/${bill.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(await responseError(res, "删除账单失败，请重试"));
      showToast("账单记录已删除");
      setBillDeleteTarget(null);
      router.refresh();
    } catch (error: unknown) {
      showToast(error instanceof Error ? error.message : "删除账单失败，请重试");
    } finally {
      setDeletingBill(false);
    }
  }

  function refresh() {
    router.refresh();
  }

  function setActiveTab(nextTab: SubscriptionDetailTab) {
    setActiveTabState(nextTab);
    if (typeof window === "undefined") return;
    const nextHash = subscriptionTabHash(nextTab);
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, "", `${window.location.pathname}${window.location.search}${nextHash}`);
    }
    window.requestAnimationFrame(() => document.getElementById(nextTab)?.scrollIntoView({ block: "start" }));
  }

  function openNewBillDrawer() {
    setEditingBill(null);
    setBillDrawerOpen(true);
  }

  function openEditBillDrawer(bill: SubscriptionBillDTO) {
    setEditingBill(bill);
    setBillDrawerOpen(true);
  }

  function closeBillDrawer() {
    setBillDrawerOpen(false);
    setEditingBill(null);
  }

  function setCoverUrlValue(value: string) {
    setCoverUrl(value);
    if (urlError) setUrlError("");
  }

  return {
    activeTab,
    setActiveTab,
    editingSub,
    setEditingSub,
    billDrawerOpen,
    editingBill,
    setEditingBill,
    moreMenuOpen,
    setMoreMenuOpen,
    uploading,
    toast,
    deleteOpen,
    setDeleteOpen,
    deletingSubscription,
    billDeleteTarget,
    deletingBill,
    urlDrawerOpen,
    setUrlDrawerOpen,
    coverUrl,
    setCoverUrl: setCoverUrlValue,
    urlError,
    busy,
    fileInputRef,
    coverInputRef,
    moreMenuRef,
    showToast,
    updateStatus,
    deleteSubscription,
    uploadFile,
    uploadCover,
    uploadCoverFromUrl,
    requestDeleteBill,
    cancelDeleteBill,
    confirmDeleteBill,
    refresh,
    openNewBillDrawer,
    openEditBillDrawer,
    closeBillDrawer
  };
}
