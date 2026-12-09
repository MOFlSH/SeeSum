import assert from "node:assert/strict";
import test from "node:test";
import {
  categoryAllowsMediaFormat,
  defaultMediaFormatForPlatform,
  findGamePlatform,
  isHistoricalPlatformMediaCombination,
  isMediaFormatAllowed,
  isPlatformMediaCombinationValid,
  isReservedPlatformValue,
  mediaFormatChoicesForPlatform,
  normalizeSelectablePlatform,
  mediaFormatsForPlatform,
  OTHER_PLATFORM_FILTER,
  platformCategoryOf,
  platformDisplayLabel,
  platformGroupOf,
  platformMatchTerms,
  platformMatchesCategory,
  platformSelectOptions,
  platformShortLabel,
  resolvePlatformValue,
  samePlatform
} from "./platforms";

test("known platforms resolve to the confirmed categories", () => {
  for (const platform of ["Switch", "Switch 2", "PS4", "PS5", "Xbox One", "Xbox Series"]) {
    assert.equal(platformCategoryOf(platform), "console", platform);
  }
  for (const platform of ["Steam", "Epic", "GOG"]) {
    assert.equal(platformCategoryOf(platform), "pc", platform);
  }
  assert.equal(platformCategoryOf("AppStore"), null);
  assert.equal(platformCategoryOf("Other"), null);
  assert.equal(platformCategoryOf("某个自定义平台"), null);
  assert.equal(platformGroupOf("某个自定义平台"), "other");
});

test("legacy Xbox stays console and keeps its display label", () => {
  assert.equal(platformCategoryOf("Xbox"), "console");
  assert.equal(platformDisplayLabel("Xbox"), "Xbox（未细分）");
  assert.equal(platformDisplayLabel("Unknown Platform"), "Unknown Platform");
});

test("aliases classify without rewriting the stored value", () => {
  assert.equal(resolvePlatformValue("Nintendo Switch"), "Switch");
  assert.equal(resolvePlatformValue("Switch 2 Edition"), "Switch 2 Edition");
  assert.equal(platformCategoryOf("Epic Games"), "pc");
  assert.equal(platformCategoryOf("Steam Deck"), "pc");
  assert.equal(platformCategoryOf("Xbox Series X"), "console");
  assert.equal(platformDisplayLabel("Epic Games"), "Epic Games");
  assert.equal(platformShortLabel("Nintendo Switch"), "Switch");
  assert.equal(platformDisplayLabel("nintendo switch"), "Nintendo Switch");
  assert.ok(samePlatform("Nintendo Switch", "Switch"));
  assert.ok(samePlatform("Epic Games", "Epic"));
  assert.ok(!samePlatform("Steam", "Switch"));
});

test("database prefilter terms normalize case, whitespace, and aliases", () => {
  const consoleTerms = platformMatchTerms({ category: "console" });
  assert.ok(consoleTerms.includes("switch"));
  assert.ok(consoleTerms.includes("xbox"));
  assert.ok(consoleTerms.includes("playstation"));
  assert.ok(!consoleTerms.includes("steam"));

  const pcTerms = platformMatchTerms({ category: "pc" });
  assert.ok(pcTerms.includes("steam"));
  assert.ok(pcTerms.includes("epic games"));
  assert.ok(pcTerms.includes("gog"));
  assert.ok(!pcTerms.includes("ps5"));

  const steamTerms = platformMatchTerms({ platform: " STEAM " });
  assert.ok(steamTerms.includes("steam"), "具体平台也按小写 / 去空格归一化");
  assert.ok(steamTerms.includes("steam deck"), "包含已识别别名");

  assert.deepEqual(platformMatchTerms({ platform: " Custom " }), ["custom"]);
  assert.deepEqual(platformMatchTerms({ platform: OTHER_PLATFORM_FILTER }), []);
  assert.deepEqual(platformMatchTerms({ category: "other" }), []);
});

test("category matching uses the same normalized semantics as database filters", () => {
  assert.ok(platformMatchesCategory(" STEAM ", "pc"));
  assert.ok(platformMatchesCategory("Nintendo  Switch", "console"));
  assert.ok(platformMatchesCategory(" steam ", "other") === false);
  assert.ok(platformMatchesCategory("某平台", "other"));
  assert.ok(platformMatchesCategory("AppStore", "other"));
  assert.ok(!platformMatchesCategory("", "other"), "未指定平台不进入其他集合");
  assert.ok(!platformMatchesCategory(null, "other"));
  assert.equal(platformDisplayLabel(OTHER_PLATFORM_FILTER), "其他 / 未分类");
});

test("media rules follow the platform: PC digital only, Switch cartridge, PS/Xbox disc", () => {
  assert.deepEqual([...mediaFormatsForPlatform("Steam")], ["DIGITAL"]);
  assert.deepEqual([...mediaFormatsForPlatform("Switch")], ["DIGITAL", "CARTRIDGE"]);
  assert.deepEqual([...mediaFormatsForPlatform("PS5")], ["DIGITAL", "DISC"]);
  assert.ok(isMediaFormatAllowed("Switch", "CARTRIDGE"));
  assert.ok(!isMediaFormatAllowed("Switch", "DISC"));
  assert.ok(!isMediaFormatAllowed("Steam", "CARTRIDGE"));
  assert.ok(isMediaFormatAllowed("Other", "DISC"));
  assert.equal(defaultMediaFormatForPlatform("Steam"), "DIGITAL");
  assert.equal(defaultMediaFormatForPlatform("Switch"), "CARTRIDGE");
  assert.equal(defaultMediaFormatForPlatform("PS5"), "DISC");
  assert.ok(categoryAllowsMediaFormat("console", "CARTRIDGE"));
  assert.ok(!categoryAllowsMediaFormat("pc", "CARTRIDGE"));
});

test("platform select options group all platforms and keep the current custom value", () => {
  const all = platformSelectOptions({ currentValue: "某平台", includeEmpty: true, emptyLabel: "全部平台" });
  assert.equal(all[0]?.value, "");
  assert.ok(all.some((option) => option.heading && option.label === "主机游戏"));
  assert.ok(all.some((option) => option.heading && option.label === "PC 游戏"));
  assert.ok(all.some((option) => option.heading && option.label === "其他 / 旧平台"));
  assert.ok(all.some((option) => option.value === "某平台" && option.label.includes("自定义")));
  assert.ok(all.some((option) => option.value === "Switch"));
  assert.ok(all.some((option) => option.value === "Epic"));
  assert.ok(!all.some((option) => option.value === "GOG" && option.heading));

  const pcOnly = platformSelectOptions({ category: "pc", includeEmpty: true, emptyLabel: "全部平台" });
  assert.ok(pcOnly.some((option) => option.value === "Steam"));
  assert.ok(!pcOnly.some((option) => option.value === "Switch"));
  assert.ok(!pcOnly.some((option) => option.heading), "单一分组不显示标题");
});

test("only confirmed platform values are canonical", () => {
  assert.equal(findGamePlatform("Switch 2")?.value, "Switch 2");
  assert.equal(findGamePlatform("switch 2")?.value, "Switch 2");
  assert.equal(findGamePlatform("PlayStation 5")?.value, "PS5");
  assert.equal(findGamePlatform("不存在"), null);
});
test("legacy alias values stay selectable when editing without being rewritten", () => {
  const options = platformSelectOptions({ category: "console", currentValue: "Nintendo Switch" });
  assert.ok(options.some((option) => option.value === "Switch"));
  assert.ok(
    options.some(
      (option) => option.value === "Nintendo Switch" && option.label.includes("当前记录")
    ),
    "编辑旧别名时保留原值可选项"
  );

  const epic = platformSelectOptions({ category: "pc", currentValue: "Epic Games" });
  assert.ok(epic.some((option) => option.value === "Epic"));
  assert.ok(epic.some((option) => option.value === "Epic Games"));
});

test("other/unclassified collection is available only in filter mode", () => {
  const filterOptions = platformSelectOptions({ includeEmpty: true, includeOtherFilter: true });
  assert.ok(
    filterOptions.some(
      (option) => option.value === OTHER_PLATFORM_FILTER && option.label.includes("其他 / 未分类")
    ),
    "筛选器提供其他 / 未分类集合项"
  );

  const formOptions = platformSelectOptions({ currentValue: "" });
  assert.ok(!formOptions.some((option) => option.value === OTHER_PLATFORM_FILTER));
});

test("historical platform + carrier combinations stay editable when unchanged", () => {
  const historical = {
    platform: "Steam",
    mediaFormat: "DISC",
    originalPlatform: "Steam",
    originalMediaFormat: "DISC"
  };
  assert.ok(isHistoricalPlatformMediaCombination(historical));
  assert.ok(isPlatformMediaCombinationValid(historical), "旧组合未改变时允许保存");
  assert.ok(!isPlatformMediaCombinationValid({ platform: "Steam", mediaFormat: "DISC" }), "新组合执行规则");

  assert.ok(
    isPlatformMediaCombinationValid({ ...historical, mediaFormat: "DIGITAL" }),
    "改成兼容载体允许保存"
  );
  assert.ok(
    !isPlatformMediaCombinationValid({ ...historical, platform: "Switch" }),
    "改平台但保留旧载体时执行新规则"
  );

  const choices = mediaFormatChoicesForPlatform("Steam", "Steam", "DISC");
  assert.deepEqual([...choices], ["DIGITAL", "DISC"], "原载体仍出现在选项中");
  assert.deepEqual(
    [...mediaFormatChoicesForPlatform("Switch", "Steam", "DISC")],
    ["DIGITAL", "CARTRIDGE"],
    "改平台后不再显示旧平台载体选项"
  );
});

test("internal collection sentinel is never selectable as a real platform", () => {
  assert.ok(isReservedPlatformValue(OTHER_PLATFORM_FILTER));
  assert.ok(isReservedPlatformValue(` ${OTHER_PLATFORM_FILTER} `));
  assert.ok(!isReservedPlatformValue("某平台"));
  assert.equal(normalizeSelectablePlatform(OTHER_PLATFORM_FILTER), "");
  assert.equal(normalizeSelectablePlatform(" steam "), " steam ");
  assert.equal(normalizeSelectablePlatform(null), "");

  const options = platformSelectOptions({ includeOtherFilter: false });
  assert.ok(!options.some((option) => option.value === OTHER_PLATFORM_FILTER));
});

test("database prefilter terms cover internal whitespace variants such as PS  4", () => {
  const consoleTerms = platformMatchTerms({ category: "console" });
  assert.ok(consoleTerms.includes("ps"), "主机预筛选词需覆盖 PS  4 这类写法");
  assert.ok(consoleTerms.includes("switch"));
  assert.ok(consoleTerms.includes("playstation"));

  const ps4Terms = platformMatchTerms({ platform: "PS4" });
  assert.ok(ps4Terms.includes("ps"));
  assert.ok(ps4Terms.includes("ps 4"));
});

test("platform options keep exact historical values alongside canonical values", () => {
  for (const [currentValue, expectedValue] of [
    ["steam", "steam"],
    [" steam ", " steam "],
    ["Nintendo Switch", "Nintendo Switch"],
    [" 某平台 ", " 某平台 "]
  ] as const) {
    const options = platformSelectOptions({ currentValue });
    assert.ok(
      options.some((option) => option.value === expectedValue),
      `选项必须保留精确保存值：${expectedValue}`
    );
    assert.ok(
      options.some((option) => option.label.includes("当前记录") || option.label.includes("自定义")),
      `历史值需要有可识别的当前/自定义标签：${expectedValue}`
    );
  }

  const lowerSteam = platformSelectOptions({ category: "pc", currentValue: "steam" });
  assert.ok(lowerSteam.some((option) => option.value === "Steam"), "规范选项仍保留");
  assert.ok(lowerSteam.some((option) => option.value === "steam"), "小写历史值仍可被精确回显");
});
