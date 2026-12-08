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

export const categoryIconNameMap: Record<string, string> = {
  Laptop: "macbook",
  Monitor: "computer",
  Smartphone: "smartphone",
  Tablet: "tablet",
  Headphones: "headphone",
  Keyboard: "keyboard",
  Mouse: "mouse",
  Watch: "watch",
  Printer: "printer",
  Router: "router",
  Tv: "tv-2",
  Plug: "plug",
  Cloud: "cloud",
  Sparkles: "sparkling-2",
  Home: "home-4",
  Building: "building-4",
  Sofa: "sofa",
  Bed: "hotel-bed",
  Shirt: "t-shirt",
  Camera: "camera-lens",
  Gamepad2: "gamepad",
  Wrench: "tools",
  Hammer: "hammer",
  Scissors: "scissors-cut",
  BookOpen: "book-open",
  FileList: "file-list-3",
  Folder: "folder-3",
  Archive: "archive-drawer",
  Car: "car",
  Bike: "bike",
  Plane: "plane",
  Train: "train",
  Suitcase: "suitcase",
  Gift: "gift",
  Trophy: "trophy",
  Music: "music-2",
  Film: "movie-2",
  Palette: "palette",
  Plant: "plant",
  Cup: "cup",
  Wallet: "wallet-3",
  BankCard: "bank-card",
  HeartPulse: "heart-pulse",
  FirstAid: "first-aid-kit",
  ShoppingBag: "shopping-bag-3",
  Calendar: "calendar-check",
  Clock: "time",
  Shield: "shield-check",
  Warning: "alarm-warning",
  Service: "service",
  Box: "box-1"
};

export function categoryIcon(name?: string | null) {
  return categoryIconMap[name ?? ""] ?? "box-1";
}

export function taxonomyIcon(icon?: string | null, categoryName?: string | null) {
  return categoryIconNameMap[icon ?? ""] ?? categoryIcon(categoryName) ?? "box-1";
}
