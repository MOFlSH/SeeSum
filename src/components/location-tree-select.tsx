"use client";

import { useMemo } from "react";
import { buildLocationTree, descendantLocationIds, flattenLocationTree } from "@/lib/locations";
import { CustomSelect } from "@/components/custom-select";
import type { Location } from "@/lib/types";

type Props = {
  locations: Location[];
  value: string;
  onChange: (value: string) => void;
  name?: string;
  label?: string;
  placeholder?: string;
  disabledIds?: string[];
  allowEmpty?: boolean;
  className?: string;
};

export function LocationTreeSelect({
  locations,
  value,
  onChange,
  name,
  label,
  placeholder = "未设置位置",
  disabledIds = [],
  allowEmpty = true,
  className = "select"
}: Props) {
  const flattened = useMemo(() => flattenLocationTree(buildLocationTree(locations).roots), [locations]);
  const disabledSet = useMemo(() => new Set(disabledIds), [disabledIds]);

  return (
    <>
      {label && <label>{label}</label>}
      <CustomSelect
        name={name}
        value={value}
        onChange={onChange}
        options={[
          ...(allowEmpty ? [{ value: "", label: placeholder }] : []),
          ...flattened.map((location) => ({
            value: location.id,
            label: `${"　".repeat(location.depth)}${location.depth > 0 ? "└ " : ""}${location.fullPath}`,
            disabled: disabledSet.has(location.id)
          }))
        ]}
        className={className === "select" ? "full-width" : className}
      />
    </>
  );
}

export function disabledSelfAndDescendants(locations: Location[], locationId?: string) {
  return locationId ? descendantLocationIds(locations, locationId) : [];
}
