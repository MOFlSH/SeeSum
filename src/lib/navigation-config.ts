export type NavigationGroupId = "overview" | "records" | "matters" | "management";

export type NavigationEntry = {
  href: string;
  label: string;
  icon: string;
  description: string;
  group: NavigationGroupId;
};

export type NavigationGroup = {
  id: NavigationGroupId;
  label: string;
  items: readonly NavigationEntry[];
};

/**
 * 主导航的唯一配置源。桌面和移动端共用同一组顺序、名称与分组。
 */
export const navigationGroups: readonly NavigationGroup[] = [
  {
    id: "overview",
    label: "总览",
    items: [
      { href: "/", label: "资产总览", icon: "home-5", description: "查看资产、订阅和游戏总览", group: "overview" },
      { href: "/insights", label: "统计分析", icon: "line-chart", description: "查看实物、订阅与游戏统计", group: "overview" },
      { href: "/timeline", label: "资产时间线", icon: "time", description: "按时间回顾资产与游戏事件", group: "overview" }
    ]
  },
  {
    id: "records",
    label: "我的记录",
    items: [
      { href: "/assets", label: "实物资产", icon: "box-3", description: "浏览、筛选与管理实物资产", group: "records" },
      { href: "/subscriptions", label: "订阅服务", icon: "repeat-2", description: "管理续费与周期支出", group: "records" },
      { href: "/games", label: "游戏库", icon: "gamepad", description: "管理游戏版本与消费记录", group: "records" }
    ]
  },
  {
    id: "matters",
    label: "事项",
    items: [
      { href: "/reminders", label: "提醒中心", icon: "notification-3", description: "处理续费、保修与自定义提醒", group: "matters" }
    ]
  },
  {
    id: "management",
    label: "管理",
    items: [
      { href: "/locations", label: "位置管理", icon: "map-pin-2", description: "整理位置层级与资产归属", group: "management" },
      { href: "/taxonomy", label: "分类与标签", icon: "price-tag-3", description: "维护分类、标签与分组", group: "management" },
      { href: "/trash", label: "回收站", icon: "delete-bin-6", description: "恢复或清理已移除记录", group: "management" },
      { href: "/settings", label: "设置", icon: "settings-4", description: "管理主题、币种与集成设置", group: "management" }
    ]
  }
] as const;

export const navigationEntries: readonly NavigationEntry[] = navigationGroups.flatMap((group) => group.items);
