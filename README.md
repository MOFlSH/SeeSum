# 悉数 SeeSum

桌面优先的个人实物资产管理 Web 应用。第一版聚焦实物资产、软件服务订阅、维护记录、附加项、附件、提醒、趋势洞悉和本地备份。

## 本地运行

```bash
npm install
npm run db:push
npm run db:seed
npm run dev
```

打开 `http://localhost:3000`。

## Docker

```bash
docker compose up --build
```

数据保存在 `data/`，附件保存在 `uploads/`。
