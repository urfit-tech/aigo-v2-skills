interface DatabaseClient {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
}

interface Env {
  ASSETS: Fetcher;
  DB: DatabaseClient;
  FILES: R2Bucket;
  STORAGE_SIGNING_KEY: string;
}

interface PlatformCaller {
  userId: string;
  tenantId: string | null;
  roles: string[];
  teams: string[];
  aal: number;
}

const ALLOWED_CUSTOMER_COLUMNS = ["id", "name", "email", "tier", "updated_at"] as const;
const WRITABLE_CUSTOMER_COLUMNS = ["name", "email", "tier"] as const;
const WRITER_ROLES = new Set(["owner", "admin", "sales_editor"]);

function parseCsvHeader(value: string | null): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function requireInternalCaller(headers: Headers): PlatformCaller | null {
  const userId = headers.get("x-aigo-user-id");
  if (!userId) return null;
  return {
    userId,
    tenantId: headers.get("x-aigo-tenant-id"),
    roles: parseCsvHeader(headers.get("x-aigo-roles")),
    teams: parseCsvHeader(headers.get("x-aigo-teams")),
    aal: Number(headers.get("x-aigo-aal") ?? 0),
  };
}

function canWriteCustomers(caller: PlatformCaller): boolean {
  return caller.roles.some((role) => WRITER_ROLES.has(role));
}

async function signFilePath(secret: string, key: string, expiresAtUnix: number): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    new TextEncoder().encode(`${key}:${expiresAtUnix}`),
  );
  return Array.from(new Uint8Array(mac), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function timingSafeHexEqual(expectedHex: string, actualHex: string): Promise<boolean> {
  if (expectedHex.length !== actualHex.length) return false;
  const encoder = new TextEncoder();
  const a = encoder.encode(expectedHex);
  const b = encoder.encode(actualHex);
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function handleCustomersGet(url: URL, env: Env): Promise<Response> {
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 50), 1), 200);
  const offset = Math.max(Number(url.searchParams.get("offset") ?? 0), 0);
  const columns = ALLOWED_CUSTOMER_COLUMNS.join(", ");
  const rows = await env.DB.query(
    `SELECT ${columns} FROM customers ORDER BY updated_at DESC LIMIT $1 OFFSET $2`,
    [limit, offset],
  );
  return Response.json({ items: rows, limit, offset });
}

async function handleCustomersPost(
  request: Request,
  caller: PlatformCaller,
  env: Env,
): Promise<Response> {
  if (!canWriteCustomers(caller)) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  const body = (await request.json()) as Record<string, unknown>;
  const entries = WRITABLE_CUSTOMER_COLUMNS.filter((col) => Object.hasOwn(body, col));
  if (entries.length === 0) {
    return Response.json({ error: "no_writable_fields" }, { status: 400 });
  }
  const placeholders = entries.map((_, idx) => `$${idx + 1}`).join(", ");
  const values = entries.map((col) => body[col]);
  const returning = ALLOWED_CUSTOMER_COLUMNS.join(", ");
  const [created] = await env.DB.query(
    `INSERT INTO customers (${entries.join(", ")}) VALUES (${placeholders}) RETURNING ${returning}`,
    values,
  );
  return Response.json(created, { status: 201 });
}

async function handleSignedFileDownload(url: URL, env: Env): Promise<Response> {
  const key = url.searchParams.get("key") ?? "";
  const exp = Number(url.searchParams.get("exp") ?? 0);
  const sig = url.searchParams.get("sig") ?? "";
  if (!key || !sig || !Number.isFinite(exp) || exp * 1000 < Date.now()) {
    return Response.json({ error: "invalid_or_expired_signature" }, { status: 403 });
  }
  const expected = await signFilePath(env.STORAGE_SIGNING_KEY, key, exp);
  if (!(await timingSafeHexEqual(expected, sig))) {
    return Response.json({ error: "invalid_or_expired_signature" }, { status: 403 });
  }
  const object = await env.FILES.get(key);
  if (!object) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  return new Response(object.body, { headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/files/signed" && request.method === "GET") {
      return handleSignedFileDownload(url, env);
    }

    if (url.pathname.startsWith("/api/")) {
      const caller = requireInternalCaller(request.headers);
      if (!caller) {
        return Response.json({ error: "unauthorized" }, { status: 401 });
      }
      if (url.pathname === "/api/me" && request.method === "GET") {
        return Response.json(caller);
      }
      if (url.pathname === "/api/customers" && request.method === "GET") {
        return handleCustomersGet(url, env);
      }
      if (url.pathname === "/api/customers" && request.method === "POST") {
        return handleCustomersPost(request, caller, env);
      }
      return Response.json({ error: "not_found" }, { status: 404 });
    }

    return env.ASSETS.fetch(request);
  },

  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    if (controller.cron === "0 1 * * *") {
      await env.DB.query(
        "INSERT INTO daily_snapshots (snapshot_date) VALUES (CURRENT_DATE) ON CONFLICT DO NOTHING",
      );
    }
  },
};
