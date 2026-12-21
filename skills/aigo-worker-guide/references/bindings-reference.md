# `aigo-rs` Worker Bindings 設定與 API 參考手冊

| 需求 | 設定與範例 |
| --- | --- |
| 儲存與狀態 | [KV](#1-kv-kv_namespaces)、[D1](#2-d1-sqlite-d1_databases)、[PostgreSQL](#3-managed-postgresql-databases)、[R2](#4-r2-物件儲存-r2_buckets)、[Durable Objects](#5-durable-objects-durable_objects--migrations) |
| 背景工作與通訊 | [Queues](#6-queues-queues)、[Workflows](#7-workflows-workflows)、[Cron、限流與快取](#8-cron-triggers-triggersrate-limit-ratelimits-與-shared-cache)、[Service RPC 與 Tail](#9-service-bindings--rpc-services-與-tail-tail_consumers) |
| 外部服務 | [Hyperdrive、Email、Browser 與 Sandbox](#10-workers-ai-aihyperdriveemailbrowsersandbox)、[Resend 寄信](#使用-resend-寄信)、[Workers AI](#使用-workers-ai) |

## 通用 Binding 錯誤處理

KV、R2、D1、Queue 與 Database 發生 HTTP / RPC 錯誤時，請讀取結構化屬性而非解析 `error.message` 字串：

```ts
try {
  await env.DB.query("SELECT 1");
} catch (err: any) {
  const status: number | undefined = err?.status;          // 例如 409、413、503
  const problemCode: string | undefined = err?.problem?.code;
  const problemType: string | undefined = err?.problem?.type;
}
```

---

## 1. KV (`[[kv_namespaces]]`)

```toml
[[kv_namespaces]]
binding = "CACHE_KV"
id = "shop-cache"
# 本機 aigo dev 若有設 preview_id 會優先採用；省略 id 時本機以 binding 名稱代替，但正式部署必填 id
```

```ts
await env.CACHE_KV.put("session:u1", JSON.stringify({ role: "admin" }), {
  expirationTtl: 3600,
  metadata: { source: "login" },
});

const data = await env.CACHE_KV.get("session:u1", "json");
const { value, metadata } = await env.CACHE_KV.getWithMetadata("session:u1", "json");
const batch = await env.CACHE_KV.get(["session:u1", "session:u2"], "json"); // Map<string, unknown>
const page = await env.CACHE_KV.list({ prefix: "session:", limit: 100 });
await env.CACHE_KV.delete("session:u1");
```

- **上限**：UTF-8 鍵名 + metadata JSON + 原始值合計 **< 128 MiB**。

---

## 2. D1 SQLite (`[[d1_databases]]`)

```toml
[[d1_databases]]
binding = "DB"
database_name = "orders-db"
database_id = "orders-db"
migrations_dir = "migrations"       # 選填，預設 migrations
migrations_table = "d1_migrations"  # 選填
```

```ts
const order = await env.DB
  .prepare("SELECT id, total_cents FROM orders WHERE id = ?")
  .bind(orderId)
  .first<{ id: string; total_cents: number }>();

const batchResults = await env.DB.batch([
  env.DB.prepare("INSERT INTO orders (id, total_cents) VALUES (?, ?)").bind(newId, 2500),
  env.DB.prepare("UPDATE counters SET count = count + 1 WHERE key = ?").bind("orders"),
]);
```

- 每次 `execute`、`query` 或 `batch` 的完整 JSON RPC 請求上限為 **128 MiB**。
- CloudSaas 的單次查詢結果上限為 **24 MiB**，同一個 `batch()` 的所有陳述式共用這筆額度，超限回 HTTP 400。每個值計 8 bytes，另計文字與 BLOB 的原始位元組數，批次還會計入欄名。SelfHosted 和 ManagedDedicated 不設此結果上限。
- 只需要一列時用 `first()` 或 `first(column)`。若要指定哪一列，請在 SQL 加上 `ORDER BY`。單一查詢取到第一列就停止讀取，若同一段 SQL 還有其他陳述式，主機仍會執行它們。
- **跨副本注意**：轉送至租約持有者時若請求已送出但斷線，`aigo-worker-host` 回傳 HTTP `409`，呼叫端應先查詢確認寫入是否已成立。

---

## 3. Managed PostgreSQL (`[[databases]]`)

`aigo-rs` 原生擴充，用於直接讀寫同一個 Project 底下的受管 PostgreSQL 實例（例如在 Blueprint `[[databases]]` 建立的資料庫）：

```toml
[[databases]]
binding = "PG"
database = "main-postgres"
```

```ts
const rows = await env.PG.query(
  "SELECT id, email FROM users WHERE tenant_id = $1 AND active = $2 LIMIT 50",
  [tenantId, true],
);
```

- `env.PG.query(sql, params)` 以 `$1, $2...` 傳遞參數，直接回傳資料列陣列（`Array<Record<string, unknown>>`）。
- 平台不對 SQL 和參數的 JSON 請求、結果總列數或總位元組數另設固定上限。主機會讀入完整請求，分批送出結果。Worker 收完才取得整個陣列。長文清單建議只查顯示欄位，大量匯出時依穩定且唯一的鍵分頁。
- 每個 Worker Host 程序對同一專案的同一個受管 PostgreSQL 資料庫最多使用 20 條連線，其中每個 Worker 最多使用 5 條。等候名額與取得連線合計超過 2 秒會回 HTTP 503 `database connection unavailable`，此時尚未送出 SQL。
- 查詢失敗時 `query()` 會拋錯，不會回傳部分結果。可從 `error.status` 和 `error.problem?.detail` 讀取主機回報的原因。若只收到連線中斷錯誤，重試寫入前先確認資料是否已更新。

---

## 4. R2 物件儲存 (`[[r2_buckets]]`)

```toml
[[r2_buckets]]
binding = "FILES"
bucket_name = "shop-assets"
```

```ts
// 一般寫入與讀取
await env.FILES.put("reports/2026-12.pdf", pdfStream, {
  httpMetadata: { contentType: "application/pdf" },
  customMetadata: { author: "system" },
});

const obj = await env.FILES.get("reports/2026-12.pdf");
if (obj) {
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set("etag", obj.httpEtag);
  return new Response(obj.body, { headers });
}

// 跨 runner 原子條件寫入（CAS）：若 ETag 不符回傳 null，不覆寫原物件
const updated = await env.FILES.put("state.json", nextJson, {
  onlyIf: { etagMatches: currentObj.etag },
});
```

- **分塊與上限**：原生後端以 **8 MiB** 分塊寫入，單次上傳或 Multipart 單一分段上限為 **5 GiB - 5 MiB**；覆寫或刪除後舊分塊保留至少 5 分鐘供既有串流讀完。
- **切換外部 S3 後端**：為特定 bucket 設定 Secret／環境變數 `AIGO_R2_<BUCKET>_S3_ENDPOINT`（bucket 名轉大寫、非英數改底線，如 `shop-assets` -> `AIGO_R2_SHOP_ASSETS_S3_ENDPOINT`）及同前綴 `ACCESS_KEY_ID`、`SECRET_ACCESS_KEY`（或共用 `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`），選填 `BUCKET` 與 `REGION`。

---

## 5. Durable Objects (`[durable_objects]` + `[[migrations]]`)

```toml
[[durable_objects.bindings]]
name = "ROOM"
class_name = "ChatRoom"

[[migrations]]
tag = "v1"
new_sqlite_classes = ["ChatRoom"]
```

```ts
import { DurableObject } from "cloudflare:workers";

export class ChatRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, author TEXT, body TEXT)",
    );
  }

  // 直接 RPC 方法（同程序無 32 MiB 限制）
  async postMessage(author: string, body: string) {
    this.ctx.storage.sql.exec("INSERT INTO messages (author, body) VALUES (?, ?)", author, body);
    for (const ws of this.ctx.getWebSockets()) {
      ws.send(JSON.stringify({ author, body }));
    }
    await this.ctx.storage.setAlarm(Date.now() + 60_000);
    return { ok: true };
  }

  // 休眠 WebSocket 升級與事件
  async fetch(request: Request): Promise<Response> {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, ["room"]);
    server.serializeAttachment({ joinedAt: Date.now() });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    const meta = ws.deserializeAttachment();
    ws.send(JSON.stringify({ echo: String(message), meta }));
  }

  async alarm(alarmInfo: { scheduledTime: Date; retryCount: number; isRetry: boolean }) {
    // 排程清理或彙整邏輯
  }
}

// Worker 呼叫端
const stub = env.ROOM.getByName("general");
await stub.postMessage("Alice", "Hello!");

// AI-GO 擴充：完整複製某個 DO 的 SQL、KV 與 Facets 到新名稱（不含連線與 Alarm）
const forked = await env.ROOM.aigo.fork(stub.id, { name: "general-snapshot" });
```

- **狀態保存鐵律**：跨請求／跨副本狀態**必須**寫入 `this.ctx.storage`（SQL 或 KV）；類別實例上的 JS 屬性僅存在於當次持有租約的 runner 記憶體中。
- **上限**：單次頁面／快照寫入上限 **2 MiB**；單筆 KV 鍵值合計 **< 128 MiB**；休眠 WebSocket 每個物件連線資料（含附件與暫存訊息，每連線最多 256 則）合計上限 **512 KiB**。

---

## 6. Queues (`[queues]`)

```toml
[[queues.producers]]
binding = "JOBS"
queue = "image-jobs"
delivery_delay = 0

[[queues.consumers]]
queue = "image-jobs"
max_batch_size = 20
max_batch_timeout = 2.5
max_retries = 5
retry_delay = 30
dead_letter_queue = "image-jobs-dlq"
```

```ts
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    await env.JOBS.send({ imageId: "img_123" }, { delaySeconds: 10 });
    return Response.json({ queued: true });
  },

  async queue(batch: MessageBatch<{ imageId: string }>, env: Env, ctx: ExecutionContext) {
    for (const msg of batch.messages) {
      try {
        await processImage(msg.body.imageId, env);
        msg.ack();
      } catch {
        msg.retry({ delaySeconds: 60 });
      }
    }
  },
};
```

---

## 7. Workflows (`[[workflows]]`)

```toml
[[workflows]]
name = "order-fulfillment"
binding = "FULFILLMENT"
class_name = "OrderFulfillmentWorkflow"
```

```ts
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";

export class OrderFulfillmentWorkflow extends WorkflowEntrypoint<Env, { orderId: string }> {
  async run(event: WorkflowEvent<{ orderId: string }>, step: WorkflowStep) {
    const charge = await step.do("charge-card", async () => {
      return chargeOrder(event.payload.orderId); // 必須具備冪等性
    });
    await step.sleep("cooldown", "5 minutes");
    const approval = await step.waitForEvent<{ approved: boolean }>("wait-approval", {
      type: "manager-approval",
      timeout: "24 hours",
    });
    return { charge, approval };
  }
}
```

- 從 `cloudflare:workers` 匯入進入點。`cloudflare:workflows` 提供 `NonRetryableError`。範例的 `Env` 和 `chargeOrder` 由專案提供。
- 重播時會重新執行 `step.*` 以外的程式碼，所有外部副作用務必包在 `step.do()` 內並保持冪等。

---

## 8. Cron Triggers (`[triggers]`)、Rate Limit (`[[ratelimits]]`) 與 Shared Cache

```toml
compatibility_flags = ["aigo_standard_cron"]

[triggers]
crons = ["*/15 * * * *", "0 2 * * 1"]

[[ratelimits]]
name = "API_LIMITER"
namespace_id = "1001"
simple = { limit = 100, period = 60 } # period 僅支援 10 或 60 秒
```

```ts
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { success } = await env.API_LIMITER.limit({ key: req.headers.get("x-aigo-user-id") ?? "anon" });
    if (!success) return new Response("Too Many Requests", { status: 429 });

    const cached = await caches.default.match(req);
    if (cached) return cached;
    const res = Response.json({ ts: Date.now() }, { headers: { "cache-control": "public, max-age=30" } });
    await caches.default.put(req, res.clone());
    return res;
  },

  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    console.log("Triggered cron:", controller.cron, new Date(controller.scheduledTime).toISOString());
  },
};
```

---

## 9. Service Bindings & RPC (`[[services]]`) 與 Tail (`[[tail_consumers]]`)

```toml
[[services]]
binding = "AUTH"
service = "auth-worker"
entrypoint = "AuthRpc"         # 選填；省略時呼叫 default export
props = { audience = "shop" }  # 選填；被呼叫端由 this.ctx.props 讀取

[[tail_consumers]]
service = "audit-logger"
```

```ts
// 被呼叫端 auth-worker
import { WorkerEntrypoint } from "cloudflare:workers";

export class AuthRpc extends WorkerEntrypoint<Env> {
  async verifyToken(token: string) {
    return { valid: true, audience: this.ctx.props.audience };
  }
}

// 呼叫端
const result = await env.AUTH.verifyToken(bearerToken);
const httpResp = await env.AUTH.fetch("https://internal/health");
```

---

## 10. Workers AI (`[ai]`)、Hyperdrive、Email、Browser、Sandbox

```toml
[ai]
binding = "AI"

[[hyperdrive]]
binding = "LEGACY_PG"
id = "legacy-pg"
localConnectionString = "postgresql://postgres:postgres@127.0.0.1:5432/app" # 僅供本機 dev，部署自動剔除

[browser]
binding = "BROWSER"

[[send_email]]
name = "MAILER"
```

### 使用 Resend 寄信

先在 Resend 驗證寄件網域。將專案的 `RESEND_API_KEY` 放在本機 Worker 的 `.dev.vars` 或 `.env`。如果設定了 `[secrets] required`，請把 `RESEND_API_KEY` 加到清單。部署時在目標專案建立同名 Secret。先核對完整參照清單與授權。若只需這一個鍵，取得同意後執行 `aigo deploy --project <project> --secret RESEND_API_KEY`。若還需其他鍵，重複指定 `--secret` 列出所有參照，避免取代後遺漏。

本機開發時，即使已明確允許 Worker 程式從終端機環境讀取 `env.RESEND_API_KEY`，內建寄信、轉寄與回覆仍只採用專案環境檔中的金鑰。

```ts
const { messageId } = await env.MAILER.send({
  from: "support@example.com",
  to: "customer@example.net",
  subject: "已收到您的來信",
  text: "我們會盡快回覆。",
});
```

`send()`、`message.forward()` 與 `message.reply()` 以 TLS 連線至 `smtp.resend.com:465`。部署後若要收信，另設 `AIGO_EMAIL_INBOUND_SECRET`，由上游以 Bearer 或 Basic 驗證呼叫 `POST /cdn-cgi/handler/email`。

轉寄時以收信地址作為寄件者，該網域也須在 Resend 驗證。原信的 `Reply-To` 會保留，未指定時使用原寄件者。每次轉寄都會移除原信的 `Resend-Idempotency-Key`，避免寄往不同地址的郵件共用同一個去重鍵。

### 使用 Workers AI

下例假設 `[ai]` 的 `binding = "AI"`。`default` 是範例模型別名。先部署含綁定的 Worker，再到專案 AI Gateway 設定此別名，並授權該 Worker 使用，或改用已授權的別名。[本機對應、部署授權及佇列驗收](./workers-ai.md)列出必要設定和停止點。

```ts
// Workers AI（支援 shape: "openai" | "workers_ai" | "legacy"）
const answer = await env.AI.run(
  "default",
  {
    messages: [{ role: "user", content: "Summarize today's sales." }],
  },
  { shape: "openai" },
);
```
