export type Category = {
  id: string;
  name: string;
  slug?: string | null;
  icon?: string | null;
  color: string;
  description?: string | null;
  sortOrder: number;
  isEnabled: boolean;
  isSystem: boolean;
  assetCount?: number;
  totalCost?: number;
};

export type Tag = {
  id: string;
  name: string;
  color: string;
  group?: string | null;
  description?: string | null;
  sortOrder: number;
  isSystem: boolean;
  assetCount?: number;
};
export type Location = {
  id: string;
  name: string;
  parentId?: string | null;
  description?: string | null;
  icon?: string | null;
  color?: string | null;
  sortOrder?: number;
  isArchived?: boolean;
  parent?: Location | null;
  children?: Location[];
  assets?: Asset[];
  fullPath?: string;
  directAssetCount?: number;
  totalAssetCount?: number;
  directAssetValue?: number;
  totalAssetValue?: number;
  childCount?: number;
};

export type Asset = {
  id: string;
  assetCode: string;
  name: string;
  description?: string | null;
  status: "ACTIVE" | "RETIRED" | "SOLD" | "LOST";
  price: number;
  purchaseDate?: string | null;
  purchaseChannel?: string | null;
  orderNumber?: string | null;
  serialNumber?: string | null;
  warrantyExpireDate?: string | null;
  coverImage?: string | null;
  notes?: string | null;
  soldDate?: string | null;
  soldPrice?: number | null;
  retiredDate?: string | null;
  lostDate?: string | null;
  isSubscription: boolean;
  billingCycle?: string | null;
  nextRenewalDate?: string | null;
  autoRenew: boolean;
  targetType?: string | null;
  targetValue?: number | null;
  targetUnit?: string | null;
  targetDailyCost?: number | string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  subStatus?: string | null;
  subscriptionSource?: string | null;
  paymentMethod?: string | null;
  serviceUrl?: string | null;
  manageUrl?: string | null;
  usageFrequency?: string | null;
  valueRating?: number | null;
  worthKeeping?: string | null;
  category?: Category | null;
  location?: Location | null;
  tags: { tag: Tag }[];
  maintenanceRecords: MaintenanceRecord[];
  addOns: AddOn[];
  attachments: Attachment[];
  reminders: Reminder[];
  subscriptionBills?: SubscriptionBill[];
};

export type MaintenanceRecord = {
  id: string;
  date: string;
  type: string;
  cost: number;
  includeInCost: boolean;
  provider?: string | null;
  description?: string | null;
  attachment?: string | null;
  createdAt?: string;
  updatedAt?: string;
};
export type AddOn = {
  id: string;
  name: string;
  type?: string | null;
  amount: number;
  purchaseDate?: string | null;
  purchaseChannel?: string | null;
  orderNumber?: string | null;
  includeInCost: boolean;
  description?: string | null;
  attachment?: string | null;
  included: boolean;
  createdAt?: string;
  updatedAt?: string;
};
export type Attachment = { id: string; fileName: string; filePath: string; fileType: string; fileSize: number; createdAt: string };
export type Reminder = { id: string; title: string; type: string; date: string; status: string; asset?: Asset | null };
export type SubscriptionBill = {
  id?: string;
  amount: number;
  status?: string | null;
  billDate?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
};

export type TrashAssetRow = {
  id: string;
  assetCode: string;
  name: string;
  serialNumber?: string | null;
  price: number;
  status: "ACTIVE" | "RETIRED" | "SOLD" | "LOST";
  deletedAt: string;
  coverImage?: string | null;
  isSubscription: boolean;
  category?: Category | null;
  location?: Location | null;
  attachmentCount: number;
};

// ===== 游戏管理 =====

export type GameStatus =
  | "WISHLIST"
  | "BACKLOG"
  | "PLAYING"
  | "FINISHED"
  | "COMPLETED"
  | "PAUSED"
  | "DROPPED"
  | "ARCHIVED"
  | "SOLD";

export type GameMediaFormat =
  | "Digital"
  | "Cartridge"
  | "Disc"
  | "SubscriptionIncluded"
  | "Borrowed"
  | "Gift";

export type GamePlatform =
  | "Steam"
  | "Switch"
  | "PS5"
  | "PS4"
  | "Xbox"
  | "Epic"
  | "GOG"
  | "AppStore"
  | "Other";

export type GameAddOnType =
  | "DLC"
  | "SeasonPass"
  | "Expansion"
  | "Upgrade"
  | "InGamePurchase"
  | "PhysicalBonus"
  | "Other";

export type GameExternalSource =
  | "steam"
  | "igdb"
  | "rawg"
  | "giantbomb"
  | "mobygames"
  | "nintendo"
  | "manual";

export type GameAddOn = {
  id: string;
  gameId: string;
  name: string;
  type?: string | null;
  amount: number;
  purchaseDate?: string | null;
  purchaseChannel?: string | null;
  orderNumber?: string | null;
  includeInCost: boolean;
  description?: string | null;
  attachment?: string | null;
  createdAt?: string;
  updatedAt?: string | null;
};

export type GameExternalLink = {
  id: string;
  gameId: string;
  source: string;
  externalId?: string | null;
  url?: string | null;
  lastSyncedAt?: string | null;
  rawSnapshot?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Game = {
  id: string;
  title: string;
  originalTitle?: string | null;
  sortTitle?: string | null;
  description?: string | null;
  coverImage?: string | null;
  heroImage?: string | null;
  externalCoverUrl?: string | null;
  imageSyncedAt?: string | null;
  platform: string;
  store?: string | null;
  mediaFormat: GameMediaFormat;
  status: GameStatus;
  price: number;
  currency: string;
  purchaseDate?: string | null;
  purchaseChannel?: string | null;
  orderNumber?: string | null;
  region?: string | null;
  soldDate?: string | null;
  soldPrice?: number | null;
  soldChannel?: string | null;
  developer?: string | null;
  publisher?: string | null;
  releaseDate?: string | null;
  genres?: string | null;
  playtimeMinutes: number;
  startedAt?: string | null;
  finishedAt?: string | null;
  lastPlayedAt?: string | null;
  rating?: number | null;
  worthKeeping?: string | null;
  notes?: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  addOns?: GameAddOn[];
  externalLinks?: GameExternalLink[];
};

export type GameMetrics = {
  totalInvested: number;
  addOnCost: number;
  addOnTotal: number;
  realCost: number;
  heldDays: number;
  dailyCost: number;
  hourlyCost: number | null;
  playtimeHours: number;
  isPhysical: boolean;
  isSold: boolean;
};
