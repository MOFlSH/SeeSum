type IconProps = {
  name: string;
  size?: "nav" | "card" | "tag" | number;
  fill?: boolean;
  className?: string;
};

export function Icon({ name, size = "card", fill = false, className = "" }: IconProps) {
  const pixel = typeof size === "number" ? size : size === "nav" ? 18 : size === "tag" ? 14 : 16;
  const style = { fontSize: pixel, width: pixel, height: pixel, lineHeight: 1 };
  const suffix = fill ? "fill" : "line";
  return <i aria-hidden="true" className={`ri-${name}-${suffix} icon ${className}`} style={style} />;
}
