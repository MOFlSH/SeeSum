import { PrismaClient, AssetStatus, BillingCycle, ReminderType } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

const adapter = new PrismaBetterSqlite3({ url: (process.env.DATABASE_URL ?? "file:./data/seesum.db").replace(/^file:/, "") });
const prisma = new PrismaClient({ adapter });

const categories = [
  ["数码设备", "digital", "Laptop", "#698e79", "电脑、手机、平板、外设等主力设备"],
  ["家用电器", "appliance", "Plug", "#757c5d", "厨房、清洁、影音和生活电器"],
  ["软件服务", "software", "Cloud", "#1c3a13", "订阅、云服务、生产力软件和数字权益"],
  ["手办模型", "figure", "Sparkles", "#9f995b", "手办、模型、收藏摆件和周边"],
  ["家具家居", "home", "Home", "#8b9272", "家具、家居用品和空间布置"],
  ["摄影器材", "camera", "Camera", "#5f7f70", "相机、镜头、灯光和摄影附件"],
  ["游戏娱乐", "game", "Gamepad2", "#7e8662", "游戏设备、影音娱乐和休闲装备"],
  ["工具设备", "tool", "Wrench", "#6c7a57", "维修、创作、户外和专业工具"],
  ["书籍资料", "book", "BookOpen", "#8a855a", "纸质书、资料、课程和学习素材"],
  ["其它", "other", "Box", "#999b8a", "暂时不适合归入其它分类的资产"]
];

const tags = [
  ["高频使用", "使用频率", "#d8eadf"],
  ["低频使用", "使用频率", "#e8ecd9"],
  ["闲置", "使用频率", "#ece7dc"],
  ["备用", "使用频率", "#e1e7d6"],
  ["值得购买", "价值判断", "#d7ead5"],
  ["后悔购买", "价值判断", "#eadfd8"],
  ["贵重", "价值判断", "#e8e2c9"],
  ["性价比高", "价值判断", "#dce8d2"],
  ["生产力", "使用场景", "#d7e4df"],
  ["娱乐", "使用场景", "#e4e0d2"],
  ["收藏", "使用场景", "#e9e2cf"],
  ["桌面设备", "使用场景", "#dce5dc"],
  ["易丢", "风险提醒", "#ead9d4"],
  ["需维护", "风险提醒", "#e6dfd3"]
];

async function main() {
  for (const [index, [name, slug, icon, color, description]] of categories.entries()) {
    await prisma.category.upsert({
      where: { name },
      update: { slug, icon, color, description, sortOrder: index, isSystem: true },
      create: { name, slug, icon, color, description, sortOrder: index, isSystem: true }
    });
  }

  for (const [index, [name, group, color]] of tags.entries()) {
    await prisma.tag.upsert({
      where: { name },
      update: { group, color, sortOrder: index, isSystem: true },
      create: { name, group, color, sortOrder: index, isSystem: true }
    });
  }

  const home = await prisma.location.upsert({
    where: { id: "seed-home" },
    update: { icon: "Home", color: "#7b8b72", sortOrder: 0 },
    create: { id: "seed-home", name: "家里", icon: "Home", color: "#7b8b72", sortOrder: 0 }
  });
  const study = await prisma.location.upsert({
    where: { id: "seed-study" },
    update: { parentId: home.id, icon: "BookOpen", color: "#8fa7b0", sortOrder: 0 },
    create: { id: "seed-study", name: "书房", parentId: home.id, icon: "BookOpen", color: "#8fa7b0", sortOrder: 0 }
  });
  const desk = await prisma.location.upsert({
    where: { id: "seed-desk" },
    update: { parentId: study.id, icon: "Monitor", color: "#698e79", sortOrder: 0 },
    create: { id: "seed-desk", name: "书桌", parentId: study.id, icon: "Monitor", color: "#698e79", sortOrder: 0 }
  });
  const living = await prisma.location.upsert({
    where: { id: "seed-living-room" },
    update: { parentId: home.id, icon: "Sofa", color: "#b9a895", sortOrder: 1 },
    create: { id: "seed-living-room", name: "客厅", parentId: home.id, icon: "Sofa", color: "#b9a895", sortOrder: 1 }
  });
  await prisma.location.upsert({
    where: { id: "seed-tv-cabinet" },
    update: { parentId: living.id, icon: "Tv", color: "#a9b4bf", sortOrder: 0 },
    create: { id: "seed-tv-cabinet", name: "电视柜", parentId: living.id, icon: "Tv", color: "#a9b4bf", sortOrder: 0 }
  });
  await prisma.location.upsert({
    where: { id: "seed-storage" },
    update: { parentId: home.id, icon: "Archive", color: "#a6937d", sortOrder: 2 },
    create: { id: "seed-storage", name: "储物间", parentId: home.id, icon: "Archive", color: "#a6937d", sortOrder: 2 }
  });
  const officeRoot = await prisma.location.upsert({
    where: { id: "seed-office-root" },
    update: { icon: "Building", color: "#6d8c89", sortOrder: 1 },
    create: { id: "seed-office-root", name: "公司", icon: "Building", color: "#6d8c89", sortOrder: 1 }
  });
  const office = await prisma.location.upsert({
    where: { id: "seed-office" },
    update: { name: "工位", parentId: officeRoot.id, icon: "Monitor", color: "#7899a0", sortOrder: 0 },
    create: { id: "seed-office", name: "工位", parentId: officeRoot.id, icon: "Monitor", color: "#7899a0", sortOrder: 0 }
  });
  await prisma.location.upsert({
    where: { id: "seed-parents-home" },
    update: { icon: "Home", color: "#cbbdab", sortOrder: 2 },
    create: { id: "seed-parents-home", name: "父母家", icon: "Home", color: "#cbbdab", sortOrder: 2 }
  });

  if ((await prisma.asset.count()) === 0) {
    const digital = await prisma.category.findUniqueOrThrow({ where: { name: "数码设备" } });
    const software = await prisma.category.findUniqueOrThrow({ where: { name: "软件服务" } });
    const photo = await prisma.category.findUniqueOrThrow({ where: { name: "摄影器材" } });
    const productivity = await prisma.tag.findUniqueOrThrow({ where: { name: "生产力" } });
    const precious = await prisma.tag.findUniqueOrThrow({ where: { name: "贵重" } });

    const mac = await prisma.asset.create({
      data: {
        assetCode: "SS-2026-0001",
        name: "MacBook Pro 14",
        description: "主力开发设备",
        categoryId: digital.id,
        locationId: desk.id,
        price: 14999,
        purchaseDate: new Date("2025-11-18"),
        purchaseChannel: "Apple Store",
        serialNumber: "C02SEESUM001",
        warrantyExpireDate: new Date("2026-11-18"),
        tags: { create: [{ tagId: productivity.id }, { tagId: precious.id }] },
        maintenanceRecords: { create: [{ date: new Date("2026-05-20"), type: "清洁", cost: 0, includeInCost: false, description: "键盘与屏幕清洁" }] },
        addOns: { create: [{ name: "保护套", type: "保护", amount: 199, purchaseDate: new Date("2025-11-20"), includeInCost: true, included: true }] }
      }
    });

    const chat = await prisma.asset.create({
      data: {
        assetCode: "SS-2026-0002",
        name: "Sony A7C II",
        description: "旅行与家庭摄影",
        categoryId: photo.id,
        locationId: office.id,
        price: 12999,
        purchaseDate: new Date("2025-06-12"),
        warrantyExpireDate: new Date("2027-06-12"),
        tags: { create: [{ tagId: precious.id }] }
      }
    });

    await prisma.asset.create({
      data: {
        assetCode: "SS-2026-0003",
        name: "ChatGPT Plus",
        description: "工作与学习订阅",
        categoryId: software.id,
        price: 20,
        purchaseDate: new Date("2026-01-01"),
        isSubscription: true,
        billingCycle: BillingCycle.MONTHLY,
        nextRenewalDate: new Date("2026-06-08"),
        autoRenew: true,
        tags: { create: [{ tagId: productivity.id }] }
      }
    });

    await prisma.asset.create({
      data: {
        assetCode: "SS-2026-0004",
        name: "旧款 iPad",
        categoryId: digital.id,
        locationId: home.id,
        status: AssetStatus.RETIRED,
        price: 3999,
        purchaseDate: new Date("2021-04-22"),
        retiredDate: new Date("2025-12-01")
      }
    });

    await prisma.reminder.createMany({
      data: [
        { title: "ChatGPT Plus 即将续费", type: ReminderType.SUBSCRIPTION_RENEWAL, date: new Date("2026-06-08"), assetId: chat.id },
        { title: "MacBook 保修还有 30 天检查", type: ReminderType.WARRANTY_EXPIRY, date: new Date("2026-10-18"), assetId: mac.id }
      ]
    });
  }
}

main().finally(async () => prisma.$disconnect());
