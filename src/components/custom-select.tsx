"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/icon";

type Option = {
  value: string;
  label: string;
  disabled?: boolean;
  /** 分组标题，不可选择也不参与键盘导航。 */
  heading?: boolean;
};

type CustomSelectProps = {
  id?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  placeholder?: string;
  selectedLabelPrefix?: string;
  ariaLabel?: string;
  className?: string;
  style?: React.CSSProperties;
  disabled?: boolean;
};

const fieldLabels: Record<string, string> = {
  acquisitionType: "获得方式",
  autoRenew: "续费模式",
  billingCycle: "计费周期",
  categoryId: "分类",
  gameStatus: "游戏状态",
  locationId: "位置",
  mediaFormat: "载体",
  parentId: "上级位置",
  paymentMethod: "付款方式",
  platform: "平台",
  playStatus: "游玩状态",
  priority: "优先级",
  sort: "排序",
  status: "状态",
  subscriptionSource: "订阅来源",
  tagId: "标签",
  targetType: "使用成本目标",
  targetUnit: "目标单位",
  type: "事件类型",
  wishPlatform: "期望平台",
  wishPriority: "愿望优先级",
  ownershipStatus: "持有状态"
};

export function CustomSelect({
  id,
  name,
  value,
  onChange,
  options,
  placeholder = "请选择",
  selectedLabelPrefix = "",
  ariaLabel,
  className = "",
  style,
  disabled = false
}: CustomSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const selectId = useId();

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedOption = options.find((opt) => opt.value === value && !opt.heading);
  const selectedIndex = options.findIndex((opt) => opt.value === value && !opt.disabled && !opt.heading);
  const isSelectable = (opt: Option | undefined) => Boolean(opt && !opt.disabled && !opt.heading);
  const firstEnabledIndex = options.findIndex(isSelectable);
  const fieldLabel = ariaLabel ?? fieldLabels[name ?? ""] ?? (placeholder !== "请选择" ? placeholder : undefined);
  const accessibleName = fieldLabel
    ? `${fieldLabel}，当前${selectedOption?.label ?? placeholder}`
    : undefined;

  useEffect(() => {
    if (isOpen) {
      setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : firstEnabledIndex);
    }
  }, [firstEnabledIndex, isOpen, selectedIndex]);

  function openDropdown() {
    setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : firstEnabledIndex);
    setIsOpen(true);
  }

  function selectOption(index: number) {
    const option = options[index];
    if (!option || !isSelectable(option)) return;
    onChange(option.value);
    setIsOpen(false);
    setHighlightedIndex(index);
  }

  function moveHighlight(direction: 1 | -1) {
    if (options.length === 0) return;
    setHighlightedIndex((current) => {
      let next = current < 0 ? (direction === 1 ? -1 : options.length) : current;
      for (let step = 0; step < options.length; step += 1) {
        next = (next + direction + options.length) % options.length;
        if (isSelectable(options[next])) return next;
      }
      return current;
    });
  }

  function handleTriggerKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      setIsOpen(false);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!isOpen) openDropdown();
      else moveHighlight(1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) openDropdown();
      else moveHighlight(-1);
      return;
    }
    if (event.key === "Home" && isOpen) {
      event.preventDefault();
      setHighlightedIndex(firstEnabledIndex);
      return;
    }
    if (event.key === "End" && isOpen) {
      event.preventDefault();
      for (let index = options.length - 1; index >= 0; index -= 1) {
        if (isSelectable(options[index])) {
          setHighlightedIndex(index);
          break;
        }
      }
      return;
    }
    if ((event.key === "Enter" || event.key === " ") && isOpen) {
      event.preventDefault();
      selectOption(highlightedIndex);
    }
  }

  return (
    <div
      ref={containerRef}
      className={`custom-select-container ${className}`}
      style={{ position: "relative", display: "inline-block", ...style }}
    >
      {name && <input type="hidden" name={name} value={value} />}
      <button
        id={id}
        type="button"
        disabled={disabled}
        className={`custom-select-trigger ${isOpen ? "open" : ""} ${disabled ? "disabled" : ""}`}
        onClick={() => !disabled && (isOpen ? setIsOpen(false) : openDropdown())}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? `${selectId}-listbox` : undefined}
        aria-label={accessibleName}
        aria-activedescendant={isOpen && highlightedIndex >= 0 ? `${selectId}-option-${highlightedIndex}` : undefined}
        title={selectedOption ? `${selectedLabelPrefix}${selectedOption.label}` : placeholder}
      >
        <span className="custom-select-label">
          {selectedOption ? `${selectedLabelPrefix}${selectedOption.label}` : placeholder}
        </span>
        <Icon
          name="arrow-down-s"
          size={14}
          className={`custom-select-chevron ${isOpen ? "rotate" : ""}`}
        />
      </button>

      {isOpen && (
        <ul className="custom-select-dropdown" id={`${selectId}-listbox`} role="listbox" aria-label={fieldLabel ?? "选项"}>
          {options.map((opt, index) => {
            if (opt.heading) {
              return (
                <li
                  key={opt.value}
                  role="presentation"
                  aria-hidden="true"
                  className="custom-select-group-heading"
                >
                  {opt.label}
                </li>
              );
            }
            const isSelected = opt.value === value;
            const isDisabled = opt.disabled;
            return (
              <li
                key={opt.value}
                id={`${selectId}-option-${index}`}
                role="option"
                aria-selected={isSelected}
                aria-disabled={isDisabled}
                className={`custom-select-option ${isSelected ? "selected" : ""} ${isDisabled ? "disabled" : ""} ${highlightedIndex === index ? "highlighted" : ""}`}
                onMouseEnter={() => !isDisabled && setHighlightedIndex(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectOption(index)}
              >
                <span>{opt.label}</span>
                {isSelected && <Icon name="check" size={12} className="custom-select-check" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
