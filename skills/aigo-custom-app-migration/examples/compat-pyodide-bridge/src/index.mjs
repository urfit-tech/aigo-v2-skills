import { resolve } from "node:path";
import { createPythonEngine } from "./engine.mjs";

const APP_ID = "00000000-0000-0000-0000-000000000001";
const PUBLISHED_TABLES = {
  customers: {
    columns: ["id", "name", "email", "tier"],
    permissions: new Set(["select"]),
  },
};

const engine = createPythonEngine({
  workerScriptPath: resolve(import.meta.dirname, "python-thread.mjs"),
  bootstrapPath: resolve(import.meta.dirname, "python-bootstrap.py"),
  pyodideDir: resolve(import.meta.dirname, "../python/pyodide"),
  wheelPaths: [],
  actionsDir: resolve(import.meta.dirname, "../actions"),
});

async function handlePythonHostCall(env, method, rawPayload) {
  if (method !== "db.query") {
    return JSON.stringify({ ok: false, message: `Unsupported host method: ${method}` });
  }
  const { table, filters, limit, offset } = JSON.parse(rawPayload);
  const grant = PUBLISHED_TABLES[table];
  if (!grant || !grant.permissions.has("select")) {
    return JSON.stringify({ ok: false, message: `Table not granted: ${table}` });
  }

  const allowedSet = new Set(grant.columns);
  const whereClauses = [];
  const params = [];
  for (const [col, val] of Object.entries(filters ?? {})) {
    if (!allowedSet.has(col)) {
      return JSON.stringify({ ok: false, message: `Column not granted: ${col}` });
    }
    params.push(val);
    whereClauses.push(`${col} = $${params.length}`);
  }
  const safeLimit = Math.min(Math.max(Number(limit ?? 100), 1), 200);
  const safeOffset = Math.max(Number(offset ?? 0), 0);
  params.push(safeLimit, safeOffset);

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";
  const sql = `SELECT ${grant.columns.join(", ")} FROM ${table} ${whereSql} LIMIT $${params.length - 1} OFFSET $${params.length}`;
  const rows = await env.DB.query(sql, params);
  return JSON.stringify({ ok: true, result: rows });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const actionMatch = /^\/api\/v1\/actions\/apps\/([^/]+)\/run\/([a-zA-Z0-9_-]+)$/.exec(
      url.pathname,
    );

    if (actionMatch && request.method === "POST") {
      const [, appId, actionName] = actionMatch;
      if (appId !== APP_ID) {
        return Response.json({ detail: "App not found" }, { status: 404 });
      }
      const userId = request.headers.get("x-aigo-user-id");
      if (!userId) {
        return Response.json({ detail: "Unauthorized" }, { status: 401 });
      }
      const body = await request.json().catch(() => ({}));
      const roles = (request.headers.get("x-aigo-roles") ?? "")
        .split(",")
        .map((r) => r.trim())
        .filter(Boolean);

      const outcome = await engine.run(
        {
          app_id: APP_ID,
          action: actionName,
          params: body.params ?? {},
          user_id: userId,
          user_roles: roles,
          timeoutMs: 30_000,
        },
        (method, payload) => handlePythonHostCall(env, method, payload),
      );

      if (outcome.timeout) {
        return Response.json({ detail: "Action execution timed out" }, { status: 504 });
      }
      if (!outcome.envelope.ok) {
        return Response.json(
          { detail: outcome.envelope.error },
          { status: outcome.envelope.status ?? 500 },
        );
      }
      return Response.json({ result: outcome.envelope.result });
    }

    if (url.pathname === "/api/v1" || url.pathname.startsWith("/api/v1/")) {
      return Response.json(
        { detail: `Legacy route ${request.method} ${url.pathname} is not implemented` },
        { status: 501 },
      );
    }

    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      return Response.json({ detail: "Unknown API route" }, { status: 404 });
    }

    const asset = await env.ASSETS.fetch(request);
    const pageRequest = request.method === "GET" || request.method === "HEAD";
    if (asset.status !== 404 || !pageRequest || /\.[^/]+$/.test(url.pathname)) return asset;
    return env.ASSETS.fetch(new Request(new URL("/", url), request));
  },
};
