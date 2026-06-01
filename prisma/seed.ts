import { PrismaClient, AssetStatus, BillingCycle, ReminderType } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

const adapter = new PrismaBetterSqlite3({ url: (process.env.DATABASE_URL ?? "file:./data/seesum.db").replace(/^file:/, "") });
const prisma = new PrismaClient({ adapter });

const categories = [
  ["数码设备", "Laptop", "#698e79"],
  ["家用电器", "Plug", "#757c5d"],
  ["软件服务", "Cloud", "#1c3a13"],
  ["手办模型", "Sparkles", "#9f995b"],
  ["家具家居", "Home", "#8b9272"],
  ["摄影器材", "Camera", "#5f7f70"],
  ["游戏娱乐", "Gamepad2", "#7e8662"],
  ["工具设备", "Wrench", "#6c7a57"],
  ["书籍资料", "BookOpen", "#8a855a"],
  ["其它", "Box", "#999b8a"]
];

async function main() {
  for (const [index, [name, icon, color]] of categories.entries()) {
    await prisma.category.upsert({
      where: { name },
      update: { icon, color, sort: index },
      create: { name, icon, color, sort: index }
    });
  }

  for (const name of ["高频使用", "贵重", "生产力", "娱乐", "收藏", "备用", "值得购买", "后悔购买", "低频使用", "易丢"]) {
    await prisma.tag.upsert({ where: { name }, update: {}, create: { name } });
  }

  const home = await prisma.location.upsert({ where: { id: "seed-home" }, update: {}, create: { id: "seed-home", name: "家里" } });
  const study = await prisma.location.upsert({ where: { id: "seed-study" }, update: {}, create: { id: "seed-study", name: "书房", parentId: home.id } });
  const desk = await prisma.location.upsert({ where: { id: "seed-desk" }, update: {}, create: { id: "seed-desk", name: "书桌", parentId: study.id } });
  const office = await prisma.location.upsert({ where: { id: "seed-office" }, update: {}, create: { id: "seed-office", name: "公司 / 工位" } });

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
