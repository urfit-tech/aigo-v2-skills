// 冒煙測試：用 PGlite 當 PostgreSQL，直接呼叫 Worker 的 fetch。
//   npm ci --ignore-scripts && bun smoke.ts
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import worker, { type Env } from "./src/index.ts";

const APP_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_APP_ID = "22222222-2222-4222-8222-222222222222";
const TENANT_ID = "33333333-3333-4333-8333-333333333333";
const LEGACY_USER_ID = "44444444-4444-4444-8444-444444444444";
// 由舊平台使用的 Python bcrypt 5.1.0 以 bcrypt.gensalt() 預設成本產生。
const LEGACY_HASH = "$2b$12$N8sgbQ4.9Nm8sz0gTS/vPOq.bFu/f3.8dgpQMsqUCZUbUA7PomXVK";
const LEGACY_PASSWORD = "legacy-password-1";
const LEGACY_HASH_CJK = "$2b$12$djyQaYlpUMPHhJ1uv85ADOSCwQbnmP8lJuu0NoYS6EWRT8fD4HORO";
const LEGACY_PASSWORD_CJK = "舊密碼測試一二三";

const pg = new PGlite();
await pg.exec(readFileSync(join(import.meta.dirname, "migrations/0001_app_users.sql"), "utf8"));

// 平台的 env.DB.query() 把字串參數宣告成 text、整數宣告成 int8，不讓 PostgreSQL 自行推斷。
// 這裡用相同的型別宣告，SQL 少了 ::uuid 這類轉型時測試會失敗。
function proxyParamType(value: unknown): number {
  if (typeof value === "string") return 25; // text
  if (typeof value === "boolean") return 16; // bool
  if (typeof value === "number") return Number.isInteger(value) ? 20 : 701; // int8 / float8
  return 0; // null：交給 PostgreSQL 推斷
}

const env: Env = {
  DB: {
    query: async (sql, params = []) =>
      (await pg.query(sql, params, { paramTypes: params.map(proxyParamType) })).rows as never,
  },
  APP_AUTH_KEY: "smoke-test-key-with-at-least-32-characters",
  APP_SLUG: "member-portal",
  LEGACY_APP_ID: APP_ID,
  LEGACY_TENANT_ID: TENANT_ID,
  ALLOWED_ORIGINS: "https://portal.example.com",
};

async function call(
  method: string,
  path: string,
  options: { body?: unknown; token?: string; origin?: string; slug?: string; env?: Env } = {},
) {
  const headers = new Headers();
  if (options.body !== undefined) headers.set("content-type", "application/json");
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.origin) headers.set("origin", options.origin);
  const response = await worker.fetch(
    new Request(
      `https://portal.example.com/api/v1/custom-app-auth/${options.slug ?? "member-portal"}${path}`,
      { method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) },
    ),
    options.env ?? env,
  );
  return { status: response.status, body: (await response.json()) as Record<string, any> };
}

// 1. 匯入腳本：舊平台匯出 → SQL → 套用。會員 id 與 hash 原樣保留。
const dir = mkdtempSync(join(tmpdir(), "external-app-auth-"));
const exportFile = join(dir, "users.jsonl");
const base = {
  tenant_id: TENANT_ID,
  custom_app_id: APP_ID,
  avatar_url: null,
  extra_data: { note: "o'brien" },
  is_active: true,
  last_login_at: null,
  created_at: "2026-07-01T00:00:00+00:00",
  updated_at: "2026-07-01T00:00:00+00:00",
};
writeFileSync(
  exportFile,
  [
    { ...base, id: LEGACY_USER_ID, email: "legacy@example.com", password_hash: LEGACY_HASH, display_name: "Legacy" },
    {
      ...base,
      id: "55555555-5555-4555-8555-555555555555",
      email: "cjk@example.com",
      password_hash: LEGACY_HASH_CJK.replace("$2b$", "$2a$"),
      display_name: "中文",
    },
    {
      ...base,
      id: "66666666-6666-4666-8666-666666666666",
      email: null,
      password_hash: null,
      display_name: "LINE only",
    },
    {
      ...base,
      id: "77777777-7777-4777-8777-777777777777",
      email: "off@example.com",
      password_hash: LEGACY_HASH,
      display_name: "Disabled",
      is_active: false,
    },
  ]
    .map((user) => JSON.stringify(user))
    .join("\n"),
);
const importer = join(import.meta.dirname, "scripts/import-users.mjs");
const sql = execFileSync("node", [importer, "--app-id", APP_ID, exportFile], { encoding: "utf8" });
await pg.exec(sql);
await pg.exec(sql); // 重跑不產生重複資料
assert.equal((await pg.query("SELECT count(*)::int AS n FROM _aigo_app_users")).rows[0].n, 4);
assert.throws(() =>
  execFileSync("node", [importer, "--app-id", OTHER_APP_ID, exportFile], { stdio: "pipe" }),
);

// 2. 舊密碼免重設即可登入（$2b$ 與 $2a$、ASCII 與中文）。
const started = performance.now();
const legacy = await call("POST", "/login", {
  body: { email: " LEGACY@example.com ", password: LEGACY_PASSWORD },
});
const loginMs = performance.now() - started;
assert.equal(legacy.status, 200);
assert.equal(legacy.body.user.id, LEGACY_USER_ID);
assert.equal(legacy.body.token_type, "Bearer");
assert.equal(legacy.body.expires_in, 900);
assert.equal("password_hash" in legacy.body.user, false);
assert.deepEqual(legacy.body.user.extra_data, { note: "o'brien" });
assert.equal(
  (await call("POST", "/login", { body: { email: "cjk@example.com", password: LEGACY_PASSWORD_CJK } })).status,
  200,
);

// 3. 失敗路徑。
const wrong = await call("POST", "/login", { body: { email: "legacy@example.com", password: "nope" } });
assert.deepEqual([wrong.status, wrong.body.detail], [401, "帳號或密碼錯誤"]);
assert.equal((await call("POST", "/login", { body: { email: "ghost@example.com", password: "x" } })).status, 401);
assert.equal(
  (await call("POST", "/login", { body: { email: "off@example.com", password: LEGACY_PASSWORD } })).status,
  403,
);
assert.equal(
  (await call("POST", "/login", { body: { email: "legacy@example.com", password: `${LEGACY_PASSWORD}${"x".repeat(72)}` } }))
    .status,
  401,
);
assert.equal((await call("POST", "/login", { slug: "other-app", body: {} })).status, 404);
assert.equal(
  (await call("POST", "/login", { origin: "https://evil.example.com", body: { email: "a@b.co", password: "x" } })).status,
  403,
);
assert.equal((await call("GET", "/me")).status, 401);
assert.equal((await call("GET", "/me", { token: "a.b.c" })).status, 401);
const otherApp = await call("GET", "/me", {
  token: legacy.body.access_token,
  env: { ...env, LEGACY_APP_ID: OTHER_APP_ID },
});
assert.equal(otherApp.status, 401);
const otherKey = await call("GET", "/me", {
  token: legacy.body.access_token,
  env: { ...env, APP_AUTH_KEY: "another-key-with-at-least-32-characters!" },
});
assert.equal(otherKey.status, 401);

// 4. me、改名。
const me = await call("GET", "/me", { token: legacy.body.access_token });
assert.deepEqual([me.status, me.body.email], [200, "legacy@example.com"]);
const renamed = await call("PATCH", "/me", { token: legacy.body.access_token, body: { display_name: "  新名字  " } });
assert.deepEqual([renamed.status, renamed.body.display_name], [200, "新名字"]);
assert.equal((await call("PATCH", "/me", { token: legacy.body.access_token, body: { display_name: "　" } })).status, 422);

// 5. Refresh Token 輪替：舊 token 只能用一次，並發時只有一個成功。
const rotated = await call("POST", "/refresh", { body: { refresh_token: legacy.body.refresh_token } });
assert.equal(rotated.status, 200);
assert.notEqual(rotated.body.refresh_token, legacy.body.refresh_token);
assert.equal((await call("POST", "/refresh", { body: { refresh_token: legacy.body.refresh_token } })).status, 401);
const race = await Promise.all(
  [1, 2, 3].map(() => call("POST", "/refresh", { body: { refresh_token: rotated.body.refresh_token } })),
);
assert.deepEqual(race.map((r) => r.status).sort(), [200, 401, 401]);
const current = race.find((r) => r.status === 200)!.body;
await pg.query(
  "UPDATE _aigo_app_user_sessions SET expires_at = now() - interval '1 minute' WHERE custom_app_user_id = $1 AND NOT is_revoked",
  [LEGACY_USER_ID],
);
const expired = await call("POST", "/refresh", { body: { refresh_token: current.refresh_token } });
assert.deepEqual([expired.status, expired.body.detail], [401, "Refresh Token 已過期"]);

// 6. 註冊、重複註冊、登出。
const registered = await call("POST", "/register", {
  origin: "https://portal.example.com",
  body: { email: "New@Example.com", password: "new-password", display_name: "New" },
});
assert.equal(registered.status, 201);
assert.deepEqual(
  [registered.body.user.email, registered.body.user.custom_app_id, registered.body.user.tenant_id],
  ["new@example.com", APP_ID, TENANT_ID],
);
const stored = await pg.query<{ password_hash: string }>(
  "SELECT password_hash FROM _aigo_app_users WHERE id = $1",
  [registered.body.user.id],
);
assert.match(stored.rows[0].password_hash, /^\$2b\$12\$/);
const duplicate = await call("POST", "/register", {
  body: { email: "new@example.com", password: "another-one", display_name: "Dup" },
});
assert.deepEqual([duplicate.status, duplicate.body.detail], [409, "此 Email 已被註冊"]);
for (const body of [
  { email: "bad", password: "new-password", display_name: "x" },
  { email: "a@b.co", password: "short", display_name: "x" },
  { email: "a@b.co", password: "密".repeat(25), display_name: "x" },
  { email: "a@b.co", password: "new-password", display_name: " " },
]) {
  assert.equal((await call("POST", "/register", { body })).status, 422);
}
const out = await call("POST", "/logout", {
  token: registered.body.access_token,
  body: { refresh_token: registered.body.refresh_token },
});
assert.equal(out.status, 200);
assert.equal((await call("POST", "/refresh", { body: { refresh_token: registered.body.refresh_token } })).status, 401);

// 7. 改密碼：撤銷全部 Refresh Token，舊密碼失效，新密碼可登入。
const second = await call("POST", "/login", { body: { email: "new@example.com", password: "new-password" } });
const badChange = await call("POST", "/me/password", {
  token: second.body.access_token,
  body: { current_password: "wrong", new_password: "changed-password" },
});
assert.equal(badChange.status, 401);
const changed = await call("POST", "/me/password", {
  token: second.body.access_token,
  body: { current_password: "new-password", new_password: "changed-password" },
});
assert.deepEqual([changed.status, changed.body.message], [200, "密碼已更新，請重新登入"]);
assert.equal((await call("POST", "/refresh", { body: { refresh_token: second.body.refresh_token } })).status, 401);
assert.equal((await call("POST", "/login", { body: { email: "new@example.com", password: "new-password" } })).status, 401);
assert.equal(
  (await call("POST", "/login", { body: { email: "new@example.com", password: "changed-password" } })).status,
  200,
);

// 8. 停用後，尚未過期的 Access Token 也立即失效。
await pg.query("UPDATE _aigo_app_users SET is_active = false WHERE id = $1", [LEGACY_USER_ID]);
assert.equal((await call("GET", "/me", { token: legacy.body.access_token })).status, 403);

// 9. 已部署的平台把 Secret 放在 process.env，env 參數裡沒有；兩邊都要讀得到。
const { APP_AUTH_KEY: smokeKey, ...withoutKey } = env;
const credentials = { email: "new@example.com", password: "changed-password" };
process.env.APP_AUTH_KEY = smokeKey;
const viaProcess = await call("POST", "/login", { body: credentials, env: withoutKey });
assert.equal(viaProcess.status, 200);
assert.equal((await call("GET", "/me", { token: viaProcess.body.access_token })).status, 200);
delete process.env.APP_AUTH_KEY;

// 10. 金鑰缺少或太短：在讀寫資料庫之前就失敗，不留下簽不出 token 的 session。
const countSessions = async () =>
  (await pg.query<{ n: number }>("SELECT count(*)::int AS n FROM _aigo_app_user_sessions")).rows[0].n;
const before = await countSessions();
for (const broken of [withoutKey, { ...env, APP_AUTH_KEY: "too-short" }]) {
  await assert.rejects(call("POST", "/login", { body: credentials, env: broken }), /APP_AUTH_KEY/);
}
assert.equal(await countSessions(), before);

await pg.close();
console.log(`ok (legacy bcrypt login ${Math.round(loginMs)} ms)`);
