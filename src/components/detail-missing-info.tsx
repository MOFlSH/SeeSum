"use client";

import { Icon } from "@/components/icon";
import { detailEditorOpenEvent } from "@/lib/detail-interactions";

export function DetailMissingInfo({
  labels,
  entityId,
  onOpen
}: {
  labels: string[];
  entityId?: string;
  onOpen?: () => void;
}) {
  if (labels.length === 0) return null;

  function openEditor() {
    if (onOpen) {
      onOpen();
      return;
    }
    if (entityId) {
      window.dispatchEvent(new CustomEvent(detailEditorOpenEvent, { detail: { entityId } }));
    }
  }

  return (
    <div className="detail-missing-info" role="status">
      <Icon name="information-2" size="tag" />
      <span>还有 {labels.length} 项资料待完善：{labels.join("、")}</span>
      {(onOpen || entityId) && (
        <button className="btn small secondary" type="button" onClick={openEditor}>
          补充资料
        </button>
      )}
    </div>
  );
}
