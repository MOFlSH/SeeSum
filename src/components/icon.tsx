type IconProps = {
  name: string;
  size?: "nav" | "card" | "tag" | number;
  fill?: boolean;
  className?: string;
};

export function Icon({ name, size = "card", fill = false, className = "" }: IconProps) {
  const pixel = typeof size === "number" ? size : size === "nav" ? 18 : size === "tag" ? 14 : 16;
  const style = { fontSize: pixel, width: pixel, height: pixel, lineHeight: 1 };
  
  // 1. Strip redundant "ri-" prefix if passed
  const baseName = name.startsWith("ri-") ? name.slice(3) : name;
  
  // 2. Determine final class name
  let finalClass = "";
  if (baseName.endsWith("-line") || baseName.endsWith("-fill")) {
    finalClass = `ri-${baseName}`;
  } else {
    // Known Remix Icons that do not have a separate -line/-fill suffix
    const suffixlessIcons = [
      "attachment-2",
      "list-check",
      "list-check-2",
      "list-ordered",
      "list-unordered",
      "list-radio"
    ];
    
    if (suffixlessIcons.includes(baseName)) {
      finalClass = `ri-${baseName}`;
    } else {
      const suffix = fill ? "fill" : "line";
      finalClass = `ri-${baseName}-${suffix}`;
    }
  }

  return <i aria-hidden="true" className={`${finalClass} icon ${className}`} style={style} />;
}
