# SPA 路由與存取控制

## 適用條件

確認[評估結果](./assessment.md)、原前端所用的全域變數、API 路徑與 `access_mode`。策略 A 與策略 B 兩份範例的身分來源都假設是內部應用。外部使用者改用[外部會員登入範例](../examples/external-app-auth/README.md)。

## 選擇前端路由

| 需求 | 使用方式 |
| --- | --- |
| 策略 A，將一般 SPA 和 API 放在同一個 Worker | 使用[原生設定](../examples/native-spa-pg/wrangler.toml)和[TypeScript 範例](../examples/native-spa-pg/src/index.ts)，由靜態資產提供 SPA，`/api/*` 先交給 Worker。 |
| 策略 B，保留舊 API、控制 HTML 或區分缺檔 | 使用[相容層設定](../examples/compat-pyodide-bridge/wrangler.toml)和[請求處理程式](../examples/compat-pyodide-bridge/src/index.mjs)，由 Worker 先判斷路徑。 |

## 設定與影響

### 策略 A

`[assets]` 支援 `not_found_handling` 與 `run_worker_first`。不支援 `_headers` 與 `_redirects`。

```toml
name = "crm-portal"
main = "src/index.ts"
compatibility_date = "2026-01-01"
compatibility_flags = ["aigo_standard_cron"]

[assets]
directory = "./public"
binding = "ASSETS"
not_found_handling = "single-page-application"
run_worker_first = ["/api/*"]
```

### 策略 B

```toml
[assets]
directory = "./public"
binding = "ASSETS"
run_worker_first = true
```

1. 先攔截舊版 `/api/v1` 和其他 `/api` 路由，未實作的舊 API 回 501，未知的其他 API 回 404，不交給 SPA。
2. 其餘請求先呼叫 `env.ASSETS.fetch(request)`。只在沒有副檔名的頁面路徑、方法為 `GET` 或 `HEAD` 且資產回 404 時，才在 Worker 內讀取首頁。
3. 使用 `env.ASSETS.fetch(new Request(new URL("/", url), request))`，其中 `url` 是原請求網址。直接取 `/index.html` 可能得到導向首頁的 307。內部取 `/` 可保留瀏覽器的原路徑和查詢參數。若應用的頁面名稱含點，先按實際路由調整判斷。

## 執行步驟

1. **`internal`（內部員工應用）**：
   - 部署時啟用 `--access-gated`（並在路由或 Blueprint 設定 `allowed_teams`）。
   - `aigo-gateway` 會自動清除任何外部偽造的 `x-aigo-*` 標頭，通過平台登入驗證後注入：
     - `x-aigo-user-id`、`x-aigo-tenant-id`
     - `x-aigo-roles`（逗號分隔）、`x-aigo-teams`（逗號分隔）
     - `x-aigo-aal`（驗證等級 `1`/`2`/`3`）、`x-aigo-signature`
   - **帳號 ID 對齊注意**：新平台 `x-aigo-user-id` 與舊資料庫內的 `user_id` / `permissions` 可能不同。若舊程式檢查細粒度 permission 字串（如 `sale.write`、`builder.access`），需在 Worker 設定中建立角色對權限映射或新舊使用者映射表。
2. **`external`（外部客戶／終端使用者應用）**：
   - **切勿**開啟 `--access-gated`（平台 IAP 門禁僅供租戶內部帳號登入，會擋住外部終端用戶）。
   - 在 Worker 內實作應用專屬帳號驗證（例如對應舊 `/api/v1/custom-app-auth/{slug}/{login,register,refresh,logout,me}`）。[外部會員登入範例](../examples/external-app-auth/src/index.ts)已實作以下前兩項，並附[建表語句](../examples/external-app-auth/migrations/0001_app_users.sql)與[會員匯入腳本](../examples/external-app-auth/scripts/import-users.mjs)：
     - 匯入舊 `custom_app_users` 的 `password_hash`（bcrypt 格式），在 Worker 內以純 JS `bcryptjs` 驗證，讓既有外部用戶免重設密碼無縫登入。
     - 簽發短期 HMAC/JWT Access Token 與 Refresh Token（使用 Project Secret 如 `APP_AUTH_KEY`）。
     - 若 `allow_anonymous_access = true`，未帶 Bearer Token 的請求僅開放 `is_public_readable` 資料表查詢與允許匿名的功能。
3. **`self_built`** 使用已確認的整合身分與 Open API 權限。逐一比對[舊版路由](./ctx-and-routes-mapping.md)，不要隱含沿用內部帳號。

將共用 HTML 限於公開的啟動設定。需使用個人資料時，在驗證後取得，避免把個人資訊或憑證寫入共用資產。

## 成功判定

- 重新整理 `/reports/1?filter=team`，首頁內容直接回傳 200，不帶 `Location`。瀏覽器保留路徑與查詢參數，`HEAD` 回應無本文。另在實際前端確認載入指定頁面。
- 相容層的靜態檔案正常載入。缺少的 `/missing.js` 回 404，`/api/v1/missing` 回 501，`/api/other` 回 404。
- 分別核對內部成員、外部帳號和匿名使用者的登入與[資料權限](./data-and-jobs.md)。只測試適用的身分，不使用真實使用者的憑證作示例。

## 失敗處理

遇到重新導向時先檢查 `run_worker_first`、實際讀取的資產路徑和回應標頭。遇到 401 或 403 先核對路由門禁、登入方式和新舊 ID 對照。保留現有存取限制，定位差異後再切換。
