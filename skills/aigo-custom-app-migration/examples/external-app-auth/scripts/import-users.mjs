#!/usr/bin/env node
// 把舊平台 custom_app_users 的匯出檔（每行一個 JSON 物件）轉成可套用到
// _aigo_app_users 的 SQL。只讀檔與輸出文字，不連線任何資料庫。
//
//   node scripts/import-users.mjs --app-id <舊 custom_apps.id> users.jsonl > import.sql
//
// 所有欄位原樣保留，包含會員 id、email 與 password_hash。統計只印筆數，不印 email。

import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BCRYPT_HASH = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
const COLUMNS = [
  "id",
  "tenant_id",
  "custom_app_id",
  "email",
  "password_hash",
  "display_name",
  "avatar_url",
  "extra_data",
  "is_active",
  "last_login_at",
  "created_at",
  "updated_at",
];

function text(value) {
  if (value === null || value === undefined) return "NULL";
  const string = String(value);
  if (string.includes("\0")) throw new Error("NUL byte in text value");
  return `'${string.replaceAll("'", "''")}'`;
}

function uuid(value, field) {
  if (typeof value !== "string" || !UUID.test(value)) throw new Error(`${field} is not a UUID`);
  return `'${value.toLowerCase()}'::uuid`;
}

function timestamp(value, field) {
  if (value === null || value === undefined) return "NULL";
  if (Number.isNaN(Date.parse(value))) throw new Error(`${field} is not a timestamp`);
  return `${text(value)}::timestamptz`;
}

function row(user, appId) {
  if (user.custom_app_id?.toLowerCase() !== appId) throw new Error("custom_app_id does not match --app-id");
  if (typeof user.display_name !== "string" || !user.display_name) throw new Error("display_name is empty");
  if (user.password_hash !== null && !BCRYPT_HASH.test(user.password_hash ?? "")) {
    throw new Error("password_hash is not a bcrypt hash");
  }
  if (typeof user.is_active !== "boolean") throw new Error("is_active is not a boolean");
  return [
    uuid(user.id, "id"),
    uuid(user.tenant_id, "tenant_id"),
    uuid(user.custom_app_id, "custom_app_id"),
    text(user.email),
    text(user.password_hash),
    text(user.display_name),
    text(user.avatar_url),
    `${text(JSON.stringify(user.extra_data ?? {}))}::jsonb`,
    user.is_active ? "true" : "false",
    timestamp(user.last_login_at, "last_login_at"),
    timestamp(user.created_at, "created_at"),
    timestamp(user.updated_at, "updated_at"),
  ];
}

const { values, positionals } = parseArgs({
  options: { "app-id": { type: "string" } },
  allowPositionals: true,
});
const appId = values["app-id"]?.toLowerCase();
if (!appId || !UUID.test(appId) || positionals.length !== 1) {
  console.error("usage: import-users.mjs --app-id <uuid> <users.jsonl>");
  process.exit(2);
}

const lines = readFileSync(positionals[0], "utf8").split("\n").filter((line) => line.trim());
const seen = new Set();
const statements = [];
const stats = { total: 0, with_password: 0, without_password: 0, without_email: 0, inactive: 0 };
lines.forEach((line, index) => {
  try {
    const user = JSON.parse(line);
    const cells = row(user, appId);
    if (seen.has(cells[0])) throw new Error("duplicate id");
    seen.add(cells[0]);
    statements.push(
      `INSERT INTO _aigo_app_users (${COLUMNS.join(", ")})\nVALUES (${cells.join(", ")})\nON CONFLICT (id) DO NOTHING;`,
    );
    stats.total += 1;
    stats[user.password_hash ? "with_password" : "without_password"] += 1;
    if (user.email === null) stats.without_email += 1;
    if (!user.is_active) stats.inactive += 1;
  } catch (error) {
    console.error(`line ${index + 1}: ${error.message}`);
    process.exit(1);
  }
});

console.log(["BEGIN;", "SET LOCAL standard_conforming_strings = on;", ...statements, "COMMIT;"].join("\n"));
console.error(JSON.stringify(stats));
