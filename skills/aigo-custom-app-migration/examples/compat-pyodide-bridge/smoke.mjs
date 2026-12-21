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

const ASSETS = {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/index.html") return Response.redirect("https://example.invalid/", 307);
    if (pathname !== "/") return new Response(null, { status: 404 });
    return new Response(request.method === "HEAD" ? null : "SPA index");
  },
};
for (const method of ["GET", "HEAD"]) {
  const page = new Request("https://example.invalid/reports/1?filter=team", { method });
  const html = await worker.fetch(page, { ASSETS });
  assert.equal(html.status, 200);
  assert.equal(html.headers.get("location"), null);
  assert.equal(await html.text(), method === "HEAD" ? "" : "SPA index");
}
for (const [path, status] of [
  ["/api/v1/unknown", 501],
  ["/api/unknown", 404],
  ["/missing.js", 404],
]) {
  const result = await worker.fetch(new Request("https://example.invalid" + path), { ASSETS });
  assert.equal(result.status, status);
}
console.log("SPA deep links passed");
