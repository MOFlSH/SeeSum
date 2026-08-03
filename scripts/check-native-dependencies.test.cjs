const assert = require("node:assert/strict");
const test = require("node:test");

const {
  checkNativeDependencies,
  repairNativeDependencies,
} = require("./check-native-dependencies.cjs");

function alwaysExists() {
  return true;
}

function neverExists() {
  return false;
}

/** 构造一个能通过健康检查的 fake Database */
function healthyDatabaseFactory() {
  return function FakeDatabase() {
    return {
      prepare() {
        return {
          get() {
            return { ok: 1 };
          },
        };
      },
      close() {},
    };
  };
}

/** 构造一个 require 时抛错的工厂 */
function throwingRequireFactory(error) {
  return function throwingRequire() {
    throw error;
  };
}

test("returns not-installed when node_modules/better-sqlite3 is missing", () => {
  const result = checkNativeDependencies({
    existsFn: neverExists,
    requireFn: throwingRequireFactory(new Error("should not be called")),
  });

  assert.equal(result.ok, false);
  assert.equal(result.status, "not-installed");
  assert.equal(result.errorCode, "MODULE_NOT_INSTALLED");
  assert.match(result.message, /尚未安装/);
});

test("reports healthy when module loads and executes SELECT 1", () => {
  const result = checkNativeDependencies({
    existsFn: alwaysExists,
    requireFn: () => healthyDatabaseFactory(),
  });

  assert.equal(result.ok, true);
  assert.equal(result.status, "ok");
  assert.match(result.message, /健康/);
});

test("detects ERR_DLOPEN_FAILED as ABI mismatch with actionable message", () => {
  const abiError = Object.assign(new Error("A dynamic link library (DLL) initialization routine failed."), {
    code: "ERR_DLOPEN_FAILED",
  });

  const result = checkNativeDependencies({
    existsFn: alwaysExists,
    requireFn: throwingRequireFactory(abiError),
  });

  assert.equal(result.ok, false);
  assert.equal(result.status, "abi-mismatch");
  assert.equal(result.errorCode, "ERR_DLOPEN_FAILED");
  assert.match(result.message, /ABI 不匹配/);
  assert.match(result.message, /repair:native/);
  assert.match(result.message, /NODE_MODULE_VERSION|ERR_DLOPEN_FAILED/);
});

test("detects NODE_MODULE_VERSION text error as ABI mismatch", () => {
  const versionError = new Error(
    "was compiled against a different Node.js version using NODE_MODULE_VERSION 137"
  );

  const result = checkNativeDependencies({
    existsFn: alwaysExists,
    requireFn: throwingRequireFactory(versionError),
  });

  assert.equal(result.ok, false);
  assert.equal(result.status, "abi-mismatch");
  assert.match(result.message, /ABI 不匹配/);
  assert.match(result.message, /NODE_MODULE_VERSION/);
});

test("reports MODULE_NOT_FOUND require error as not-installed", () => {
  const notFound = Object.assign(new Error("Cannot find module 'better-sqlite3'"), {
    code: "MODULE_NOT_FOUND",
  });

  const result = checkNativeDependencies({
    existsFn: alwaysExists,
    requireFn: throwingRequireFactory(notFound),
  });

  assert.equal(result.ok, false);
  assert.equal(result.status, "not-installed");
  assert.match(result.message, /repair:native/);
});

test("reports generic load errors without raw stack trace", () => {
  const generic = new Error("some unexpected loader failure");

  const result = checkNativeDependencies({
    existsFn: alwaysExists,
    requireFn: throwingRequireFactory(generic),
  });

  assert.equal(result.ok, false);
  assert.equal(result.status, "load-error");
  assert.match(result.message, /加载失败/);
});

test("detects ABI mismatch raised when opening the database (not only at require)", () => {
  // 模拟 require 成功但 new Database() 抛出 NODE_MODULE_VERSION 错误
  function abiFailingDatabaseFactory() {
    return function FakeDatabase() {
      throw new Error(
        "was compiled against a different Node.js version using NODE_MODULE_VERSION 137"
      );
    };
  }

  const result = checkNativeDependencies({
    existsFn: alwaysExists,
    requireFn: () => abiFailingDatabaseFactory(),
  });

  assert.equal(result.ok, false);
  assert.equal(result.status, "abi-mismatch");
  assert.match(result.message, /ABI 不匹配/);
  assert.match(result.message, /repair:native/);
});

test("reports query failures as load-error", () => {
  function failingDatabaseFactory() {
    return function FakeDatabase() {
      return {
        prepare() {
          throw new Error("disk I/O error");
        },
        close() {},
      };
    };
  }

  const result = checkNativeDependencies({
    existsFn: alwaysExists,
    requireFn: failingDatabaseFactory,
  });

  assert.equal(result.ok, false);
  assert.equal(result.status, "load-error");
  assert.match(result.message, /查询验证失败|加载失败/);
});

test("repair returns already-ok without running npm when healthy", () => {
  let npmRuns = 0;
  const runNpmFn = () => {
    npmRuns += 1;
    return true;
  };

  const result = repairNativeDependencies({
    existsFn: alwaysExists,
    requireFn: () => healthyDatabaseFactory(),
    runNpmFn,
  });

  assert.equal(result.ok, true);
  assert.equal(result.status, "already-ok");
  assert.equal(npmRuns, 0);
});

test("repair rebuilds once and succeeds after ABI mismatch", () => {
  const calls = [];
  const runNpmFn = (args) => {
    calls.push(args.join(" "));
    return true;
  };

  // 第一次调用（修复前检查）抛 ABI 错误；后续调用（修复后检查）返回健康实现
  let requireCalls = 0;
  const statefulRequire = () => {
    requireCalls += 1;
    if (requireCalls === 1) {
      throw Object.assign(new Error("ERR_DLOPEN_FAILED"), { code: "ERR_DLOPEN_FAILED" });
    }
    return healthyDatabaseFactory();
  };

  const result = repairNativeDependencies({
    existsFn: alwaysExists,
    requireFn: statefulRequire,
    runNpmFn,
  });

  assert.equal(result.ok, true);
  assert.equal(result.status, "repaired");
  assert.deepEqual(calls, ["rebuild better-sqlite3"]);
});

test("repair falls back to full install when rebuild fails", () => {
  const calls = [];
  const runNpmFn = (args) => {
    calls.push(args.join(" "));
    // rebuild 失败，随后完整安装成功
    if (args[0] === "rebuild") return false;
    return true;
  };

  // 修复前检查抛 ABI 错误；修复后检查成功
  let requireCalls = 0;
  const statefulRequire = () => {
    requireCalls += 1;
    if (requireCalls === 1) {
      throw Object.assign(new Error("NODE_MODULE_VERSION 137"), {
        code: "ERR_DLOPEN_FAILED",
      });
    }
    return healthyDatabaseFactory();
  };

  const result = repairNativeDependencies({
    existsFn: alwaysExists,
    requireFn: statefulRequire,
    runNpmFn,
  });

  assert.equal(result.ok, true);
  assert.equal(result.status, "repaired");
  assert.ok(calls.includes("rebuild better-sqlite3"));
  assert.ok(
    calls.includes("ci --no-audit --no-fund") || calls.includes("install --no-audit --no-fund")
  );
});

test("repair reports failed with guidance when nothing works", () => {
  const runNpmFn = () => false;

  const result = repairNativeDependencies({
    existsFn: alwaysExists,
    requireFn: () => {
      throw Object.assign(new Error("NODE_MODULE_VERSION 137"), {
        code: "ERR_DLOPEN_FAILED",
      });
    },
    runNpmFn,
  });

  assert.equal(result.ok, false);
  assert.equal(result.status, "failed");
  assert.match(result.message, /node_modules/);
  assert.match(result.message, /data\/ 与 uploads\//);
});
