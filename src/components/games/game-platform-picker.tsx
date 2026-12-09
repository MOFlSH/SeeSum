"use client";

import { CustomSelect } from "@/components/custom-select";
import { SlidingPills } from "@/components/sliding-pills";
import { gameMediaFormatV2Label } from "@/lib/format";
import {
  defaultMediaFormatForPlatform,
  isMediaFormatAllowed,
  isPlatformMediaCombinationValid,
  isReservedPlatformValue,
  mediaFormatChoicesForPlatform,
  mediaFormatsForPlatform,
  normalizeSelectablePlatform,
  platformCategoryOf,
  platformGroupOf,
  platformSelectOptions,
  samePlatform
} from "@/lib/games/platforms";
import type { GameMediaFormat, GamePlatformGroup } from "@/lib/games/types";

export type GamePlatformSelection = {
  platform: string;
  mediaFormat: string;
  category: GamePlatformGroup | "";
};

const CATEGORY_OPTIONS: Array<{ value: Exclude<GamePlatformGroup, "other">; label: string }> = [
  { value: "console", label: "主机游戏" },
  { value: "pc", label: "PC 游戏" }
];

/**
 * 新增 / 编辑游戏时的分类 + 具体平台 + 载体联动。
 * 分类不写入数据库，只用于限制平台选项与载体规则。
 */
export function GamePlatformPicker({
  platform,
  mediaFormat = "",
  category,
  onChange,
  showMedia = true,
  allowEmptyPlatform = false,
  isEditing = false,
  originalPlatform = "",
  originalMediaFormat = "",
  platformError,
  mediaError
}: {
  platform: string;
  mediaFormat?: string;
  category: GamePlatformGroup | "";
  onChange: (next: GamePlatformSelection) => void;
  showMedia?: boolean;
  allowEmptyPlatform?: boolean;
  isEditing?: boolean;
  originalPlatform?: string | null;
  originalMediaFormat?: string | null;
  platformError?: string;
  mediaError?: string;
}) {
  // 内部集合筛选标识不是可选平台；即使父组件误传，也按未选择处理。
  const selectedPlatform = normalizeSelectablePlatform(platform);
  const showOtherCategory = Boolean(selectedPlatform) && (category === "other" || platformGroupOf(selectedPlatform) === "other");
  const categories = showOtherCategory
    ? [...CATEGORY_OPTIONS, { value: "other" as const, label: "其他 / 旧平台" }]
    : CATEGORY_OPTIONS;

  const platformOptions = platformSelectOptions({
    category: category === "other" ? "other" : category,
    currentValue: selectedPlatform,
    includeEmpty: allowEmptyPlatform,
    emptyLabel: "不指定平台"
  });
  const historicalMediaChoice =
    Boolean(originalMediaFormat) &&
    mediaFormat === originalMediaFormat &&
    samePlatform(selectedPlatform, originalPlatform) &&
    !mediaFormatsForPlatform(selectedPlatform).includes(mediaFormat as GameMediaFormat);
  const mediaOptions = mediaFormatChoicesForPlatform(
    selectedPlatform,
    originalPlatform,
    originalMediaFormat
  ).map((value) => ({
    value,
    label: `${gameMediaFormatV2Label[value] ?? value}${
      value === originalMediaFormat && historicalMediaChoice ? "（原记录）" : ""
    }`
  }));
  const incompatibleMedia = Boolean(
    selectedPlatform &&
      mediaFormat &&
      !isPlatformMediaCombinationValid({
        platform: selectedPlatform,
        mediaFormat,
        originalPlatform,
        originalMediaFormat
      })
  );

  function chooseCategory(nextCategory: GamePlatformGroup) {
    if (nextCategory === category) return;
    const keepPlatform = Boolean(selectedPlatform) && platformGroupOf(selectedPlatform) === nextCategory;
    const nextPlatform = keepPlatform ? selectedPlatform : "";
    const nextMedia =
      showMedia
        ? keepPlatform && isMediaFormatAllowed(selectedPlatform, mediaFormat)
          ? mediaFormat
          : ""
        : mediaFormat;
    onChange({
      platform: nextPlatform,
      mediaFormat: nextMedia,
      category: nextCategory
    });
  }

  function choosePlatform(value: string) {
    if (!value || isReservedPlatformValue(value)) {
      onChange({
        platform: "",
        mediaFormat: showMedia ? "" : mediaFormat,
        category: allowEmptyPlatform ? "" : category
      });
      return;
    }
    // 重新选择同一平台（包括大小写 / 别名）不改变载体，避免旧记录被清空。
    if (samePlatform(value, selectedPlatform)) {
      onChange({
        platform: selectedPlatform,
        mediaFormat,
        category: platformCategoryOf(selectedPlatform) ?? category
      });
      return;
    }
    const nextCategory = platformCategoryOf(value) ?? "other";
    let nextMedia = mediaFormat;
    if (showMedia && !isMediaFormatAllowed(value, mediaFormat)) {
      // 编辑旧记录时不静默替换已有载体，要求用户重新选择。
      nextMedia = isEditing && mediaFormat ? "" : defaultMediaFormatForPlatform(value);
    }
    onChange({ platform: value, mediaFormat: nextMedia, category: nextCategory });
  }

  return (
    <div className="game-platform-picker">
      <div className="field game-platform-category-field">
        <span>游戏分类 *</span>
        <SlidingPills className="segmented-control game-platform-pills" role="group" aria-label="游戏分类">
          {categories.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`segmented-btn ${category === option.value ? "active" : ""}`}
              aria-pressed={category === option.value}
              onClick={() => chooseCategory(option.value)}
            >
              {option.label}
            </button>
          ))}
        </SlidingPills>
      </div>

      <div className={`form-grid ${showMedia ? "two" : "one"}`}>
        <div className="field">
          <span>具体平台 {allowEmptyPlatform ? "" : "*"}</span>
          <CustomSelect
            name="platform"
            value={selectedPlatform}
            onChange={choosePlatform}
            options={platformOptions}
            placeholder={allowEmptyPlatform ? "不指定平台" : "请选择平台"}
          />
          {platformError && <em className="field-error">{platformError}</em>}
        </div>

        {showMedia && (
          <div className="field">
            <span>载体</span>
            <CustomSelect
              name="mediaFormat"
              value={mediaFormat}
              onChange={(value) => onChange({ platform: selectedPlatform, mediaFormat: value, category })}
              options={mediaOptions}
              placeholder="先选择平台"
              disabled={!selectedPlatform}
            />
            {mediaError && <em className="field-error">{mediaError}</em>}
          </div>
        )}
      </div>

      {showMedia && historicalMediaChoice && (
        <p className="game-platform-hint" role="status">
          该载体来自历史记录；平台与载体都未修改时会原样保留。
        </p>
      )}

      {showMedia && incompatibleMedia && (
        <p className="game-platform-hint" role="status">
          该载体与所选平台不兼容，请重新选择载体。
        </p>
      )}
    </div>
  );
}