"use client";

import { useState } from "react";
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
  label?: string;
  name: string;
  value?: string;
  defaultValue?: string;
  error?: string;
  placeholder?: string;
  required?: boolean;
  onChange?: (value: string) => void;
};

export function DatePicker({ label, name, value, defaultValue = "", error, placeholder, required, onChange }: DatePickerProps) {
  const [internalValue, setInternalValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const selectedValue = value ?? internalValue;
  const [viewDate, setViewDate] = useState(() => selectedValue ? new Date(`${selectedValue}T00:00:00`) : new Date());
  const firstDay = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const gridStart = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1 - startOffset);
  const days = Array.from({ length: 42 }, (_, index) => new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + index));

  function update(nextValue: string) {
    setInternalValue(nextValue);
    onChange?.(nextValue);
  }

  function shiftMonth(delta: number) {
    setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + delta, 1));
  }

  function selectDate(date: Date) {
    update(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`);
    setViewDate(date);
    setOpen(false);
  }

  return (
    <div className="field seesum-date-field">
      {label && <label>{label}</label>}
      <input name={name} required={required} type="hidden" value={selectedValue} />
      <button className={`seesum-date-trigger ${open ? "active" : ""}`} onClick={() => setOpen(!open)} type="button">
        <span>{displayDate(selectedValue, placeholder)}</span>
        <Icon name="calendar-2" size="card" />
      </button>
      {open && (
        <div className="seesum-calendar-popover">
          <div className="seesum-calendar-head">
            <strong>{monthLabel(viewDate)}</strong>
            <div>
              <button onClick={() => shiftMonth(-1)} type="button" aria-label="上个月"><Icon name="arrow-left-s" size="card" /></button>
              <button onClick={() => shiftMonth(1)} type="button" aria-label="下个月"><Icon name="arrow-right-s" size="card" /></button>
            </div>
          </div>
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
          <div className="seesum-calendar-footer">
            <button onClick={() => { update(""); setOpen(false); }} type="button">清除</button>
            <button onClick={() => selectDate(new Date())} type="button">今天</button>
          </div>
        </div>
      )}
      {error && <span className="record-error">{error}</span>}
    </div>
  );
}
