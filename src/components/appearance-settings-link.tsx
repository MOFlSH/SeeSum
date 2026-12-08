import Link from "next/link";
import { Icon } from "@/components/icon";

export function AppearanceSettingsLink() {
  return <Link className="btn secondary settings-appearance-link" href="/settings"><Icon name="palette" size="card" />外观设置</Link>;
}
