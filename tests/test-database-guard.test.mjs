import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("integration test guard accepts only explicitly named local test databases", () => {
  function check(host, db) {
    const env = { ...process.env };
    if (host) env.TEST_DATABASE_URL = "postgresql:" + "//" + host + "/" + db;
    else delete env.TEST_DATABASE_URL;
    return spawnSync(process.execPath, ["scripts/check-test-database.mjs"], { env, encoding: "utf8" }).status;
  }
  assert.equal(check(null), 1);
  assert.equal(check("127.0.0.1", "qarjy"), 1);
  assert.equal(check("example.invalid", "qarjy_test"), 1);
  assert.equal(check("127.0.0.1", "qarjy_test"), 0);
  assert.equal(check("127.0.0.1", "qarjy_ci"), 0);
});
