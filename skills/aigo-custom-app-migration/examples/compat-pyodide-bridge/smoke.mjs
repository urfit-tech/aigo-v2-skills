import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const entry = resolve(process.argv[2] ?? ".", "src/index.mjs");
const { default: worker } = await import(pathToFileURL(entry).href);
const rows = [{ id: 1, name: "Ada", email: "ada@example.invalid", tier: "premium" }];
const DB = {
  async query(sql, params) {
    assert.equal(
      sql,
      "SELECT id, name, email, tier FROM customers WHERE tier = $1 LIMIT $2 OFFSET $3",
    );
    assert.deepEqual(params, ["premium", 20, 0]);
    return rows;
  },
};
const request = new Request(
  "https://example.invalid/api/v1/actions/apps/00000000-0000-0000-0000-000000000001/run/sync_report",
  {
    method: "POST",
    headers: { "x-aigo-user-id": "tester", "content-type": "application/json" },
    body: JSON.stringify({ params: { tier: "premium" } }),
  },
);
const response = await worker.fetch(request, { DB });
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), {
  result: { count: 1, items: rows, requested_by: "tester" },
});
console.log("sync_report passed");
