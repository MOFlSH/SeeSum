"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/icon";

export function todayDate() {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function isoDate(value?: string | Date | null) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

function displayDate(value: string, placeholder?: string) {
  if (!value) return placeholder ?? "选择日期";
  return value.replaceAll("-", "/");
}

function monthLabel(value: Date) {
  return `${value.getFullYear()}年${String(value.getMonth() + 1).padStart(2, "0")}月`;
}

function sameDate(a: Date, value: string) {
  return value === `${a.getFullYear()}-${String(a.getMonth() + 1).padStart(2, "0")}-${String(a.getDate()).padStart(2, "0")}`;
}

type DatePickerProps = {
  ariaLabel?: string;
  label?: string;
  name: string;
  value?: string;
  defaultValue?: string;
  error?: string;
  placeholder?: string;
  required?: boolean;
  autoFocus?: boolean;
  onChange?: (value: string) => void;
};

const dateFieldLabels: Record<string, string> = {
  billDate: "扣费日期",
  from: "开始日期",
  nextRenewalDate: "下次续费日期",
  periodEnd: "服务期结束日期",
  periodStart: "服务期开始日期",
  purchaseDate: "购买日期",
  releaseDate: "发售日期",
  retiredDate: "退役日期",
  soldDate: "卖出日期",
  to: "结束日期",
  warrantyExpireDate: "保修到期",
  lostDate: "丢失日期"
};

export function DatePicker({ ariaLabel, label, name, value, defaultValue = "", error, placeholder, required, autoFocus, onChange }: DatePickerProps) {
  const fieldId = useId();
  const [internalValue, setInternalValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const selectedValue = value ?? internalValue;
  const [viewDate, setViewDate] = useState(() => selectedValue ? new Date(`${selectedValue}T00:00:00`) : new Date());
  const [yearPageStart, setYearPageStart] = useState(() => Math.floor(viewDate.getFullYear() / 12) * 12);
  const firstDay = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const gridStart = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1 - startOffset);
  const days = Array.from({ length: 42 }, (_, index) => new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + index));
  const years = Array.from({ length: 12 }, (_, index) => yearPageStart + index);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});
  const accessibleLabel = ariaLabel ?? label ?? dateFieldLabels[name] ?? name;
  const triggerId = `seesum-date-${fieldId}`;
  const errorId = `${triggerId}-error`;

  useEffect(() => {
    function adjustPosition() {
      if (open && popoverRef.current && triggerRef.current) {
        const triggerRect = triggerRef.current.getBoundingClientRect();
        const popoverRect = popoverRef.current.getBoundingClientRect();

        const popoverWidth = popoverRect.width || 318;
        const popoverHeight = popoverRect.height || 350;

        const windowWidth = window.innerWidth;
        const windowHeight = window.innerHeight;

        const newStyle: React.CSSProperties = {};

        // 1. Horizontal adjustment (prevent right side clipping)
        const defaultRight = triggerRect.left + popoverWidth;
        if (defaultRight > windowWidth) {
          const overflowX = defaultRight - windowWidth + 16;
          const maxShift = triggerRect.left - 16;
          const shiftX = -Math.min(overflowX, maxShift);
          newStyle.left = `${shiftX}px`;
        } else {
          newStyle.left = 0;
        }

        // 2. Vertical adjustment (prevent bottom side clipping by shifting upward)
        const defaultBottom = triggerRect.bottom + popoverHeight + 8;
        if (defaultBottom > windowHeight) {
          newStyle.top = "auto";
          newStyle.bottom = "calc(100% + 8px)";
        } else {
          newStyle.top = "calc(100% + 8px)";
          newStyle.bottom = "auto";
        }

        setPopoverStyle(newStyle);
      }
    }

    if (open) {
      // Run immediately to position
      adjustPosition();

      // Listen to resize to keep correct layout
      window.addEventListener("resize", adjustPosition);
      return () => {
        window.removeEventListener("resize", adjustPosition);
      };
    }
  }, [open]);

  function update(nextValue: string) {
    setInternalValue(nextValue);
    onChange?.(nextValue);
  }

  function shiftMonth(delta: number) {
    setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + delta, 1));
  }

  function selectMonth(year: number, month: number) {
    setViewDate(new Date(year, month, 1));
    setMonthPickerOpen(false);
  }

  function selectDate(date: Date) {
    update(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`);
    setViewDate(date);
    setMonthPickerOpen(false);
    setOpen(false);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Escape" || !open) return;
    event.preventDefault();
    setOpen(false);
    setMonthPickerOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <div className="field seesum-date-field" onKeyDown={handleKeyDown}>
      {label && <label htmlFor={triggerId}>{label}</label>}
      <input name={name} required={required} type="hidden" value={selectedValue} />
      <button
        ref={triggerRef}
        id={triggerId}
        className={`seesum-date-trigger ${open ? "active" : ""}`}
        aria-label={`${accessibleLabel}，${selectedValue ? `当前${displayDate(selectedValue)}` : "请选择日期"}`}
        aria-describedby={error ? errorId : undefined}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-required={required}
        autoFocus={autoFocus}
        data-dialog-autofocus={autoFocus ? "" : undefined}
        onClick={() => { setOpen(!open); if (open) setMonthPickerOpen(false); }}
        type="button"
      >
        <span>{displayDate(selectedValue, placeholder)}</span>
        <Icon name="calendar-2" size="card" />
      </button>
      {open && (
        <div ref={popoverRef} style={popoverStyle} className="seesum-calendar-popover" role="dialog" aria-label={`${accessibleLabel}选择器`}>
          <div className="seesum-calendar-head">
            <button
              className={`seesum-calendar-title ${monthPickerOpen ? "active" : ""}`}
              onClick={() => {
                setYearPageStart(Math.floor(viewDate.getFullYear() / 12) * 12);
                setMonthPickerOpen(!monthPickerOpen);
              }}
              type="button"
            >
              {monthLabel(viewDate)}
              <Icon name={monthPickerOpen ? "arrow-up-s" : "arrow-down-s"} size="card" />
            </button>
            <div>
              <button onClick={() => shiftMonth(-1)} type="button" aria-label="上个月"><Icon name="arrow-left-s" size="card" /></button>
              <button onClick={() => shiftMonth(1)} type="button" aria-label="下个月"><Icon name="arrow-right-s" size="card" /></button>
            </div>
          </div>
          {monthPickerOpen ? (
            <div className="seesum-calendar-picker">
              <div className="seesum-calendar-years-head">
                <button onClick={() => setYearPageStart(yearPageStart - 12)} type="button" aria-label="上一组年份"><Icon name="arrow-left-s" size="card" /></button>
                <strong>{yearPageStart} - {yearPageStart + 11}</strong>
                <button onClick={() => setYearPageStart(yearPageStart + 12)} type="button" aria-label="下一组年份"><Icon name="arrow-right-s" size="card" /></button>
              </div>
              <div className="seesum-calendar-years">
                {years.map((year) => (
                  <button
                    className={year === viewDate.getFullYear() ? "selected" : ""}
                    key={year}
                    onClick={() => setViewDate(new Date(year, viewDate.getMonth(), 1))}
                    type="button"
                  >
                    {year}
                  </button>
                ))}
              </div>
              <div className="seesum-calendar-months">
                {Array.from({ length: 12 }, (_, month) => (
                  <button
                    className={month === viewDate.getMonth() ? "selected" : ""}
                    key={month}
                    onClick={() => selectMonth(viewDate.getFullYear(), month)}
                    type="button"
                  >
                    {month + 1}月
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="seesum-calendar-weekdays">
                {["一", "二", "三", "四", "五", "六", "日"].map((day) => <span key={day}>{day}</span>)}
              </div>
              <div className="seesum-calendar-grid">
                {days.map((day) => {
                  const selected = sameDate(day, selectedValue);
                  return (
                    <button
                      className={`${day.getMonth() === viewDate.getMonth() ? "" : "muted"} ${selected ? "selected" : ""} ${sameDate(day, todayDate()) ? "today" : ""}`}
                      key={day.toISOString()}
                      onClick={() => selectDate(day)}
                      type="button"
                    >
                      {day.getDate()}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          <div className="seesum-calendar-footer">
            {monthPickerOpen ? (
              <button onClick={() => setMonthPickerOpen(false)} type="button">返回日期</button>
            ) : (
              <button onClick={() => { update(""); setMonthPickerOpen(false); setOpen(false); }} type="button">清除</button>
            )}
            <button onClick={() => selectDate(new Date())} type="button">今天</button>
          </div>
        </div>
      )}
      {error && <span id={errorId} className="record-error" role="alert">{error}</span>}
    </div>
  );
}
