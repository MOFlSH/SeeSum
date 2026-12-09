"use client";

import { CustomSelect } from "@/components/custom-select";
import { DatePicker } from "@/components/date-picker";
import type { GameAddOnDTO } from "@/lib/games/types";
import { addOnAccess } from "@/lib/games/add-on-access";

export function GameAddOnParentField({ acquisitionType, parentId, onParentChange, candidates, siblings, legacyUnlinked, error }: {
  acquisitionType: string; parentId: string; onParentChange: (value: string) => void;
  candidates: GameAddOnDTO[]; siblings: GameAddOnDTO[]; legacyUnlinked: boolean; error?: string;
}) {
  if (acquisitionType !== "PASS_INCLUDED") return null;
  return <div className="field game-addon-parent-field">
    <span>所属季票 {legacyUnlinked ? "" : "*"}</span>
    <CustomSelect name="parentAddOnId" ariaLabel="所属季票" value={parentId} onChange={onParentChange} placeholder="选择所属季票" options={[
      { value: "", label: legacyUnlinked ? "未关联（历史记录）" : "请选择季票" },
      ...candidates.map((item) => {
        const access = addOnAccess(item, siblings);
        return { value: item.id, label: `${item.name}${["ended", "expired"].includes(access.state) ? ` · ${access.label}` : ""}` };
      })
    ]} />
    {!candidates.length && <p className="game-addon-field-hint">先在该版本记录季票，再关联其中包含的内容。</p>}
    {legacyUnlinked && !parentId && <p className="game-addon-field-hint">这条历史记录尚未关联季票，可保留或补充关联。</p>}
    {error && <em className="field-error">{error}</em>}
  </div>;
}

export function GameAddOnAccessFields({ inheritsPass, accessMode, onAccessModeChange, expiresAt, onExpiresChange, error }: {
  inheritsPass: boolean; accessMode: string; onAccessModeChange: (value: string) => void;
  expiresAt: string; onExpiresChange: (value: string) => void; error?: string;
}) {
  return <div className="form-section">
    <h3 className="section-title">使用权益</h3>
    <div className={`form-grid ${accessMode === "EXPIRES" ? "two" : "one"}`}>
      <div className="field"><span>使用状态</span><CustomSelect name="accessMode" ariaLabel="使用状态" value={accessMode} onChange={onAccessModeChange} options={[
        { value: "UNSPECIFIED", label: "未注明" }, { value: "AVAILABLE", label: "可用（无独立到期日）" },
        { value: "EXPIRES", label: "有到期日" }, { value: "ENDED", label: "已失效" }
      ]} /></div>
      {accessMode === "EXPIRES" && <div className="field"><span>权益到期日 *</span><DatePicker name="accessExpiresAt" ariaLabel="权益到期日" value={expiresAt} onChange={onExpiresChange} />{error && <em className="field-error">{error}</em>}</div>}
    </div>
    {inheritsPass && <p className="game-addon-field-hint">使用权随关联季票失效；另设到期日时，以较早的日期为准。</p>}
  </div>;
}
