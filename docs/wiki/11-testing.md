# 11. 测试

## 11.1 测试框架

项目**未引入** vitest / jest 等第三方测试框架,所有单元测试都是用 `tsx` + `node:assert` 自写最小化运行器。位于 `src/lib/*.test.ts` 与 `tests/*.test.ts`。

这种"零依赖测试"的取舍:

- ✅ 启动快、零学习成本、无需配置文件。
- ✅ 适合"纯函数 + 边界条件"性质的领域单元测试。
- ⚠️ 缺少 watch、覆盖率、CI 集成,组件级和 E2E 测试不在覆盖范围。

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

每个测试文件都遵循大致相同的"自写运行器"模式(伪代码,实际写法见具体文件):

```ts
import { strict as assert } from "node:assert";
import { targetFunction } from "@/lib/target";

let failed = 0;
function t(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve()
    .then(fn)
    .catch((e) => { failed++; console.error(`✗ ${name}\n  ${e.message}`); })
    .then(() => console.log(`✓ ${name}`));
}

await t("边界情况 1", () => {
  assert.equal(targetFunction(...), expected);
});
// ... 更多用例

if (failed > 0) process.exit(1);
```

### 11.3.2 运行单个文件

```bash
npx tsx src/lib/cost-utils.test.ts
# 或
npx tsx tests/metrics-helpers.test.ts
```

### 11.3.3 批量运行(简易脚本,非内置)

可以临时用 shell 一次性跑完:

```bash
# 找到所有 test.ts 并跑(注意:Windows PowerShell 与 *nix shell 语法不同)
npx tsx src/lib/*.test.ts
npx tsx tests/*.test.ts
```

> 当前仓库没有 `npm test` 脚本,运行需直接用 `tsx`。后续可补一个 npm script 统一调度。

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
- E2E(可考虑 Playwright,但目前不在项目计划内)。

## 11.5 写测试的实践建议

- **就近放**: 纯函数测试放在 `src/lib/*.test.ts`,跨模块/集成测试放在 `tests/`。
- **小而纯**: 优先测试纯函数与领域计算,避免引入 React 渲染或 fetch 模拟。
- **覆盖边界**: 日期边界(月初/月末、闰年)、状态边界(SOLD / LOST / LIFETIME)、金额边界(0 / 负数 / 极小值)。
- **断言清晰**: 用 `assert.equal` / `assert.deepEqual`,失败信息要明确指出预期值。
- **不阻塞 dev**: 测试不挂在 dev 服务器上,只在需要时手动运行,直到补上 npm script / CI。

## 11.6 后续可考虑的方向

- 加一个 `npm test` script:用 `tsx` 跑完所有 `**/*.test.ts`。
- 引入轻量 runner(如 `node --test`)替代手写 assert 模板。
- 引入 Playwright 给关键流程加 E2E(新增/编辑/删除资产、订阅续费自动重算)。
- 引入 `tsc --noEmit` + 上述测试的 CI gate。
