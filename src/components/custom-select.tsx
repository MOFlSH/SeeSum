"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";

type Option = {
  value: string;
  label: string;
  disabled?: boolean;
};

type CustomSelectProps = {
  name?: string;
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  disabled?: boolean;
};

export function CustomSelect({
  name,
  value,
  onChange,
  options,
  placeholder = "请选择",
  className = "",
  style,
  disabled = false
}: CustomSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedOption = options.find((opt) => opt.value === value);

  return (
    <div
      ref={containerRef}
      className={`custom-select-container ${className}`}
      style={{ position: "relative", display: "inline-block", ...style }}
    >
      {name && <input type="hidden" name={name} value={value} />}
      <button
        type="button"
        disabled={disabled}
        className={`custom-select-trigger ${isOpen ? "open" : ""} ${disabled ? "disabled" : ""}`}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <span className="custom-select-label">
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <Icon
          name="arrow-down-s"
          size={14}
          className={`custom-select-chevron ${isOpen ? "rotate" : ""}`}
        />
      </button>

      {isOpen && (
        <ul className="custom-select-dropdown" role="listbox">
          {options.map((opt) => {
            const isSelected = opt.value === value;
            const isDisabled = opt.disabled;
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                aria-disabled={isDisabled}
                className={`custom-select-option ${isSelected ? "selected" : ""} ${isDisabled ? "disabled" : ""}`}
                onClick={() => {
                  if (isDisabled) return;
                  onChange(opt.value);
                  setIsOpen(false);
                }}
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
