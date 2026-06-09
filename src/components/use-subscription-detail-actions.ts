"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { SubscriptionBillDTO } from "@/lib/subscription-service";

type SubscriptionDetailTab = "overview" | "bills" | "docs";

type Options = {
  subscriptionId: string;
  statusLabels: Record<string, string>;
};

type CoverUrlValidation = { url: string; error?: never } | { error: string; url?: never };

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

  const [activeTab, setActiveTab] = useState<SubscriptionDetailTab>("overview");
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
        body: JSON.stringify({ status: newStatus })
      });
      if (!res.ok) throw new Error("更新状态失败");
      showToast(`状态已更新为：${statusLabels[newStatus]}`);
      router.refresh();
    } catch (error: any) {
      showToast(error.message || "更新状态失败");
    }
  }

  async function deleteSubscription() {
    setDeleteOpen(false);
    try {
      const res = await fetch(`/api/subscriptions/${subscriptionId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("删除失败");
      showToast("订阅服务已移至回收站");
      router.push("/subscriptions");
      router.refresh();
    } catch (error: any) {
      showToast(error.message || "删除失败");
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
    } catch (error: any) {
      showToast(error.message || "上传失败");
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
      const result = await res.json();
      if (res.ok) {
        await fetch(`/api/assets/${subscriptionId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "cover", coverImage: result.thumbnailPath ?? result.originalPath })
        });
        showToast("订阅图标已更新");
        router.refresh();
      } else {
        showToast(result.error ?? "上传失败");
      }
    } catch (error: any) {
      showToast(error.message || "上传失败");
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
      const cover = await res.json();
      if (res.ok && cover.thumbnailPath) {
        await fetch(`/api/assets/${subscriptionId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "cover", coverImage: cover.thumbnailPath })
        });
        setUrlDrawerOpen(false);
        setCoverUrl("");
        showToast("URL 图标已更新");
        router.refresh();
      } else {
        setUrlError(cover.error ?? "无法从 URL 上传图标。");
      }
    } catch (error: any) {
      setUrlError(error.message || "无法从 URL 上传图标。");
    } finally {
      setBusy(false);
    }
  }

  async function deleteBill(billId: string) {
    if (!confirm("确认删除这条账单记录？")) return;
    try {
      const res = await fetch(`/api/subscriptions/${subscriptionId}/bills/${billId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("删除失败");
      showToast("账单记录已删除");
      router.refresh();
    } catch (error: any) {
      showToast(error.message || "删除失败");
    }
  }

  function refresh() {
    router.refresh();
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
    deleteBill,
    refresh,
    openNewBillDrawer,
    openEditBillDrawer,
    closeBillDrawer
  };
}
