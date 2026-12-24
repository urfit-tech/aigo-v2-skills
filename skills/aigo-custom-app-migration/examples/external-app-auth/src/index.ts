import bcrypt from "bcryptjs";

// env.DB.query() 把字串參數當成 text、整數當成 int8 送出，PostgreSQL 不會自動轉成
// uuid 或 int4。所以下面每個 uuid 參數都寫 $n::uuid，天數寫 $n::int。
interface DatabaseClient {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface Env {
  DB: DatabaseClient;
  // 已部署的 Worker 可能只在 process.env 拿得到 Secret，見 authKey()。
  APP_AUTH_KEY?: string;
  APP_SLUG: string;
  LEGACY_APP_ID: string;
  LEGACY_TENANT_ID: string;
  ALLOWED_ORIGINS?: string;
}

export interface AppUser {
  id: string;
  custom_app_id: string;
  tenant_id: string;
  email: string | null;
  display_name: string;
  avatar_url: string | null;
  extra_data: Record<string, unknown>;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

const AUTH_PREFIX = "/api/v1/custom-app-auth/";
const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_DAYS = 7;
const BCRYPT_COST = 12;
const BCRYPT_MAX_BYTES = 72;
const DISPLAY_NAME_MAX_LENGTH = 100;
const BCRYPT_HASH = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
const USER_COLUMNS =
  "id, custom_app_id, tenant_id, email, display_name, avatar_url, extra_data, is_active, last_login_at, created_at, updated_at";

const encoder = new TextEncoder();
// 帳號不存在或沒有密碼時仍跑一次 bcrypt，讓兩條失敗路徑的運算時間相近。
let dummyHash: Promise<string> | undefined;

class HttpError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromBase64Url(value: string) {
  const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(value: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}

// 平台 0.1.1 把 Secret 參照放在 process.env，fetch 的 env 參數只有 [vars] 和綁定；
// 兩邊都讀，本機 `aigo dev` 搭配 .dev.vars 也讀得到。
function authKey(env: Env): string {
  const runtime = globalThis as { process?: { env?: Record<string, string | undefined> } };
  const key = env.APP_AUTH_KEY ?? runtime.process?.env?.APP_AUTH_KEY;
  if (typeof key !== "string" || key.length < 32) {
    throw new Error("APP_AUTH_KEY must be at least 32 characters");
  }
  return key;
}

function signingKey(env: Env, usage: "sign" | "verify"): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(authKey(env)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );
}

async function signAccessToken(env: Env, user: AppUser): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = base64Url(
    encoder.encode(
      JSON.stringify({
        sub: user.id,
        custom_app_id: user.custom_app_id,
        tenant_id: user.tenant_id,
        auth_type: "custom_app_user",
        scope: "app_runtime",
        iat: now,
        exp: now + ACCESS_TOKEN_TTL_SECONDS,
      }),
    ),
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    await signingKey(env, "sign"),
    encoder.encode(`${header}.${payload}`),
  );
  return `${header}.${payload}.${base64Url(new Uint8Array(mac))}`;
}

async function verifyAccessToken(env: Env, token: string): Promise<string | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[0])));
    if (header.alg !== "HS256") return null;
    const valid = await crypto.subtle.verify(
      "HMAC",
      await signingKey(env, "verify"),
      fromBase64Url(parts[2]),
      encoder.encode(`${parts[0]}.${parts[1]}`),
    );
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[1])));
    if (payload.auth_type !== "custom_app_user") return null;
    if (payload.custom_app_id !== env.LEGACY_APP_ID) return null;
    if (typeof payload.exp !== "number" || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof DOMException) return null;
    throw error;
  }
}

function fitsBcrypt(password: string): boolean {
  return encoder.encode(password).length <= BCRYPT_MAX_BYTES;
}

async function verifyPassword(password: string, hash: string | null): Promise<boolean> {
  // bcryptjs 會把超過 72 位元組的輸入截斷；舊平台直接拒絕，這裡維持相同結果。
  if (hash !== null && BCRYPT_HASH.test(hash) && fitsBcrypt(password)) {
    return bcrypt.compare(password, hash);
  }
  dummyHash ??= bcrypt.hash("timing-equalizer-not-a-real-password", BCRYPT_COST);
  await bcrypt.compare("not-the-password", await dummyHash);
  return false;
}

function normalizeEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function validEmail(email: string): boolean {
  if (email.length < 1 || email.length > 255) return false;
  const domain = email.split("@").at(-1) ?? "";
  return email.includes("@") && domain.includes(".");
}

function requireNewPassword(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length < 6 || value.length > 128) {
    throw new HttpError(422, `${field} 長度需為 6 到 128 字元`);
  }
  return value;
}

function requireDisplayName(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name) throw new HttpError(422, "顯示名稱不可為空白");
  if (name.length > DISPLAY_NAME_MAX_LENGTH) {
    throw new HttpError(422, `顯示名稱不可超過 ${DISPLAY_NAME_MAX_LENGTH} 字`);
  }
  return name;
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) throw new HttpError(422, "請求內容必須是 JSON");
    throw error;
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new HttpError(422, "請求內容必須是 JSON 物件");
  }
  return body as Record<string, unknown>;
}

function checkOrigin(request: Request, env: Env): void {
  const allowed = (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  const origin = request.headers.get("origin");
  if (allowed.length === 0 || !origin) return;
  if (!allowed.includes(origin.replace(/\/+$/, ""))) {
    throw new HttpError(403, `此來源不在白名單中: ${origin}`);
  }
}

async function issueTokens(env: Env, user: AppUser): Promise<Response> {
  const refreshToken = hex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.query(
    `INSERT INTO _aigo_app_user_sessions (tenant_id, custom_app_user_id, refresh_token_hash, expires_at)
     VALUES ($1::uuid, $2::uuid, $3, now() + make_interval(days => $4::int))`,
    [user.tenant_id, user.id, await sha256Hex(refreshToken), REFRESH_TOKEN_TTL_DAYS],
  );
  return json({
    access_token: await signAccessToken(env, user),
    refresh_token: refreshToken,
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    token_type: "Bearer",
    user,
  });
}

/**
 * 驗證 Bearer Token 並讀回會員。其他需要會員身分的 /api 路由也用這個函式，
 * 身分一律取自 token，不接受請求指定 user id。
 */
export async function requireAppUser(request: Request, env: Env): Promise<AppUser> {
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "");
  if (!match) throw new HttpError(401, "未提供認證 Token");
  const userId = await verifyAccessToken(env, match[1]);
  if (!userId) throw new HttpError(401, "無效或已過期的 Token");
  const [user] = await env.DB.query<AppUser>(
    `SELECT ${USER_COLUMNS} FROM _aigo_app_users WHERE id = $1::uuid AND custom_app_id = $2::uuid`,
    [userId, env.LEGACY_APP_ID],
  );
  if (!user) throw new HttpError(401, "使用者不存在");
  if (!user.is_active) throw new HttpError(403, "帳號已被停用");
  return user;
}

async function register(request: Request, env: Env): Promise<Response> {
  checkOrigin(request, env);
  const body = await readBody(request);
  const email = normalizeEmail(body.email);
  if (!validEmail(email)) throw new HttpError(422, "Email 格式不正確");
  const password = requireNewPassword(body.password, "密碼");
  if (!fitsBcrypt(password)) throw new HttpError(422, "密碼過長，上限 72 位元組");
  const displayName = requireDisplayName(body.display_name);

  const [user] = await env.DB.query<AppUser>(
    `INSERT INTO _aigo_app_users (tenant_id, custom_app_id, email, password_hash, display_name)
     VALUES ($1::uuid, $2::uuid, $3, $4, $5)
     ON CONFLICT (custom_app_id, email) DO NOTHING
     RETURNING ${USER_COLUMNS}`,
    [
      env.LEGACY_TENANT_ID,
      env.LEGACY_APP_ID,
      email,
      await bcrypt.hash(password, BCRYPT_COST),
      displayName,
    ],
  );
  if (!user) throw new HttpError(409, "此 Email 已被註冊");
  const tokens = await issueTokens(env, user);
  return new Response(tokens.body, { status: 201, headers: tokens.headers });
}

async function login(request: Request, env: Env): Promise<Response> {
  checkOrigin(request, env);
  const body = await readBody(request);
  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";

  const [found] = await env.DB.query<{ id: string; password_hash: string | null; is_active: boolean }>(
    "SELECT id, password_hash, is_active FROM _aigo_app_users WHERE custom_app_id = $1::uuid AND email = $2",
    [env.LEGACY_APP_ID, email],
  );
  if (!(await verifyPassword(password, found?.password_hash ?? null))) {
    throw new HttpError(401, "帳號或密碼錯誤");
  }
  if (!found.is_active) throw new HttpError(403, "帳號已被停用");

  const [user] = await env.DB.query<AppUser>(
    `UPDATE _aigo_app_users SET last_login_at = now(), updated_at = now()
     WHERE id = $1::uuid AND is_active
     RETURNING ${USER_COLUMNS}`,
    [found.id],
  );
  if (!user) throw new HttpError(403, "帳號已被停用");
  return issueTokens(env, user);
}

async function refresh(request: Request, env: Env): Promise<Response> {
  const body = await readBody(request);
  const token = typeof body.refresh_token === "string" ? body.refresh_token : "";
  // 單一語句完成「找到未撤銷的 token 並撤銷」：兩個並發請求只有一個拿得到資料列，
  // 同一個 Refresh Token 不會換出兩組新 token。
  const [claimed] = await env.DB.query<{ user_id: string; expired: boolean }>(
    `UPDATE _aigo_app_user_sessions s
     SET is_revoked = true, updated_at = now()
     FROM _aigo_app_users u
     WHERE s.refresh_token_hash = $1
       AND s.is_revoked = false
       AND u.id = s.custom_app_user_id
       AND u.custom_app_id = $2::uuid
     RETURNING u.id AS user_id, (s.expires_at < now()) AS expired`,
    [await sha256Hex(token), env.LEGACY_APP_ID],
  );
  if (!claimed) throw new HttpError(401, "無效的 Refresh Token");
  if (claimed.expired) throw new HttpError(401, "Refresh Token 已過期");

  const [user] = await env.DB.query<AppUser>(
    `SELECT ${USER_COLUMNS} FROM _aigo_app_users WHERE id = $1::uuid AND is_active`,
    [claimed.user_id],
  );
  if (!user) throw new HttpError(401, "使用者不存在或已停用");
  return issueTokens(env, user);
}

async function updateProfile(request: Request, env: Env): Promise<Response> {
  const current = await requireAppUser(request, env);
  const displayName = requireDisplayName((await readBody(request)).display_name);
  const [user] = await env.DB.query<AppUser>(
    `UPDATE _aigo_app_users SET display_name = $1, updated_at = now()
     WHERE id = $2::uuid AND custom_app_id = $3::uuid
     RETURNING ${USER_COLUMNS}`,
    [displayName, current.id, env.LEGACY_APP_ID],
  );
  if (!user) throw new HttpError(401, "使用者不存在");
  return json(user);
}

async function changePassword(request: Request, env: Env): Promise<Response> {
  const current = await requireAppUser(request, env);
  const body = await readBody(request);
  if (typeof body.current_password !== "string" || body.current_password.length < 1) {
    throw new HttpError(422, "請提供目前密碼");
  }
  const newPassword = requireNewPassword(body.new_password, "新密碼");

  const [stored] = await env.DB.query<{ password_hash: string | null }>(
    "SELECT password_hash FROM _aigo_app_users WHERE id = $1::uuid",
    [current.id],
  );
  if (!stored?.password_hash) {
    throw new HttpError(400, "此帳號使用第三方登入，尚未設定密碼，無法變更");
  }
  if (!(await verifyPassword(body.current_password, stored.password_hash))) {
    throw new HttpError(401, "目前密碼錯誤");
  }
  if (!fitsBcrypt(newPassword)) {
    throw new HttpError(400, "新密碼不符（過長，上限 72 位元組；中文約 24 字內）");
  }

  // 改密碼與撤銷全部 Refresh Token 寫在同一個語句，兩者一起成功或一起失敗。
  // 條件帶舊 hash：另一個請求已先改過密碼時，這次不會覆寫。
  const changed = await env.DB.query(
    `WITH changed AS (
       UPDATE _aigo_app_users SET password_hash = $1, updated_at = now()
       WHERE id = $2::uuid AND password_hash = $3
       RETURNING id
     ), revoked AS (
       UPDATE _aigo_app_user_sessions SET is_revoked = true, updated_at = now()
       WHERE custom_app_user_id IN (SELECT id FROM changed) AND is_revoked = false
     )
     SELECT id FROM changed`,
    [await bcrypt.hash(newPassword, BCRYPT_COST), current.id, stored.password_hash],
  );
  if (changed.length === 0) throw new HttpError(401, "目前密碼錯誤");
  return json({ message: "密碼已更新，請重新登入" });
}

async function logout(request: Request, env: Env): Promise<Response> {
  const current = await requireAppUser(request, env);
  const body = await readBody(request);
  const token = typeof body.refresh_token === "string" ? body.refresh_token : "";
  await env.DB.query(
    `UPDATE _aigo_app_user_sessions SET is_revoked = true, updated_at = now()
     WHERE refresh_token_hash = $1 AND custom_app_user_id = $2::uuid`,
    [await sha256Hex(token), current.id],
  );
  return json({ message: "已登出" });
}

async function handleAuth(request: Request, env: Env, path: string): Promise<Response> {
  const separator = path.indexOf("/");
  const slug = separator === -1 ? path : path.slice(0, separator);
  if (slug !== env.APP_SLUG) throw new HttpError(404, "App 不存在");
  // 金鑰不合格時在讀寫資料庫之前就停，不留下簽不出 token 的 session。
  authKey(env);
  const route = `${request.method} ${separator === -1 ? "" : path.slice(separator)}`;
  switch (route) {
    case "POST /register":
      return register(request, env);
    case "POST /login":
      return login(request, env);
    case "POST /refresh":
      return refresh(request, env);
    case "POST /logout":
      return logout(request, env);
    case "GET /me":
      return json(await requireAppUser(request, env));
    case "PATCH /me":
      return updateProfile(request, env);
    case "POST /me/password":
      return changePassword(request, env);
    default:
      throw new HttpError(404, "Not Found");
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    try {
      if (pathname.startsWith(AUTH_PREFIX)) {
        return await handleAuth(request, env, pathname.slice(AUTH_PREFIX.length));
      }
      // 其他需要會員身分的路由：const user = await requireAppUser(request, env);
      throw new HttpError(404, "Not Found");
    } catch (error) {
      if (error instanceof HttpError) return json({ detail: error.detail }, error.status);
      throw error;
    }
  },
};
