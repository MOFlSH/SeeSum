# 11. 测试

## 11.1 测试框架

项目未引入 Vitest / Jest。TypeScript 测试使用 `tsx` 调用 Node.js 内置的 `node:test`，断言使用 `node:assert`；运行时脚本测试直接使用 `node --test`。测试分布在嵌套的 `src/**/*.test.ts`、`tests/*.test.ts` 与 `scripts/*.test.cjs`。

这种"零依赖测试"的取舍:

- ✅ 启动快、零学习成本、无需配置文件。
- ✅ 适合"纯函数 + 边界条件"性质的领域单元测试。
- ⚠️ 当前没有统一覆盖率门槛；组件级测试仍较少。
- ✅ 浏览器关键流程使用 Playwright，独立通过 `npm run test:e2e` 执行，不混入默认单元测试入口。

## 11.2 测试文件清单

### `src/lib/` 内的就近测试

| 文件 | 被测目标 |
| :--- | :--- |
| `dashboard-insight-dismissal.test.ts` | 首页洞悉"已知悉"的本地状态管理 |
| `reminder-center.test.ts` | 提醒中心聚合(系统+手动) |
| `subscription-cost.test.ts` | 订阅年化/折算月成本 |
| `subscription-service.test.ts` | 订阅服务核心行为(reminder 同步、续费日期推算等) |

### `tests/` 下的跨模块测试

| 文件 | 被测目标 |
| :--- | :--- |
| `asset-sort.test.ts` | 资产排序 |
| `cost-utils.test.ts` | 资产总投入/净成本/当前持有 |
| `metrics-helpers.test.ts` | `metrics.ts` 中 `buildMetricSummary` / `buildCategoryDistribution` |
| `request-abort.test.ts` | `isAbortError` 行为 |
| `subscription-detail-actions.test.ts` | 订阅详情页交互 hook |
| `subscription-trash.test.ts` | 订阅回收站逻辑 |
| `timeline.test.ts` | 时间线事件聚合 |
| `trash.test.ts` | 回收站工具 |

## 11.3 编写与运行

### 11.3.1 文件模板

测试直接使用 Node.js 内置测试 API：

```ts
import assert from "node:assert/strict";
import test from "node:test";
import { targetFunction } from "@/lib/target";

test("边界情况 1", () => {
  assert.equal(targetFunction(...), expected);
});
```

### 11.3.2 运行单个文件

```bash
npx tsx src/lib/cost-utils.test.ts
# 或
npx tsx tests/metrics-helpers.test.ts
```

### 11.3.3 默认测试入口

```bash
npm test
```

默认入口按顺序执行 Node 版本检查、`better-sqlite3` 原生模块健康检查、`scripts/*.test.cjs`，以及 `src/**/*.test.ts` 和 `tests/*.test.ts`。测试必须使用临时数据库和临时目录，不能读写本地真实数据库或 `uploads`。

若切换 Node.js 大版本后出现 ABI 不匹配：

```bash
npm run repair:native
```

也可以分组运行：

```bash
npm run test:scripts
npm run test:unit
npm run test:e2e
```

Playwright 会先运行统计 E2E 的隔离环境准备脚本。不要让 E2E 指向真实业务数据库。

## 11.4 覆盖范围(当前)

| 领域 | 覆盖 |
| :--- | :--- |
| 资产成本计算 | ✅ `cost-utils.test.ts` |
| 订阅成本估算 | ✅ `subscription-cost.test.ts` |
| 订阅服务写流程 | ✅ `subscription-service.test.ts` |
| 提醒中心聚合 | ✅ `reminder-center.test.ts` |
| 仪表盘聚合 helper | ✅ `metrics-helpers.test.ts` |
| 时间线聚合 | ✅ `timeline.test.ts` |
| 回收站 | ✅ `trash.test.ts` + `subscription-trash.test.ts` |
| 请求取消 | ✅ `request-abort.test.ts` |
| 资产排序 | ✅ `asset-sort.test.ts` |
| 洞悉"已知悉" | ✅ `dashboard-insight-dismissal.test.ts` |
| 订阅详情交互 hook | ✅ `subscription-detail-actions.test.ts` |

待补(见审查报告 v2):

- 组件级测试(`AssetManager` / `SubscriptionDetailPage` / `LocationManager` 等)。
- API route 集成测试。
- 更完整的 API route 故障注入与组件键盘交互覆盖。

## 11.5 写测试的实践建议

- **就近放**: 纯函数测试放在 `src/lib/*.test.ts`,跨模块/集成测试放在 `tests/`。
- **小而纯**: 优先测试纯函数与领域计算,避免引入 React 渲染或 fetch 模拟。
- **覆盖边界**: 日期边界(月初/月末、闰年)、状态边界(SOLD / LOST / LIFETIME)、金额边界(0 / 负数 / 极小值)。
- **断言清晰**: 用 `assert.equal` / `assert.deepEqual`,失败信息要明确指出预期值。
- **不阻塞 dev**: 测试不挂在 dev 服务器上,只在需要时手动运行,直到补上 npm script / CI。

## 11.6 后续可考虑的方向

- 引入覆盖率统计与最低门槛。
- 将 `npx tsc --noEmit`、`npm test` 与关键 Playwright 用例接入 CI gate。
