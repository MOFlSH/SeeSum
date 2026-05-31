export const categoryIconMap: Record<string, string> = {
  数码设备: "smartphone",
  家用电器: "home-gear",
  软件服务: "cloud",
  手办模型: "bear-smile",
  家具家居: "sofa",
  摄影器材: "camera-lens",
  游戏娱乐: "gamepad",
  工具设备: "tools",
  书籍资料: "book-2",
  其它: "box-1",
  未分类: "box-1"
};

export function categoryIcon(name?: string | null) {
  return categoryIconMap[name ?? ""] ?? "box-1";
}
