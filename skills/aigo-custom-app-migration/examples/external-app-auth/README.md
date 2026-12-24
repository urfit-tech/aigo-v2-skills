# 外部會員登入

舊平台 `access_mode = "external"` 的 Custom App 搬到 Worker 時，用這份範例接手 `/api/v1/custom-app-auth/{slug}/*`。舊會員的 `password_hash` 是 bcrypt，匯入後由 Worker 用 `bcryptjs` 驗證，會員不必重設密碼。

路徑、請求欄位、回應欄位和錯誤訊息都對齊舊平台，前端只需要把 API 位址換成新網域。

## 適用條件

- 舊 App 用 Email 加密碼登入。
- 部署時不加 `--access-gated`。平台登入只認租戶內部帳號，會擋掉外部會員。
- 同一個資料庫可以放多個 App 的會員，每個 Worker 只讀寫 `LEGACY_APP_ID` 那一個 App 的資料列。

LINE 與其他第三方登入、管理端的會員列表與停用、匿名存取都不在範例內，見[尚未包含](#尚未包含)。

## 檔案

| 檔案 | 用途 |
| --- | --- |
| [`src/index.ts`](./src/index.ts) | 七個端點，以及給其他路由用的 `requireAppUser()`。 |
| [`migrations/0001_app_users.sql`](./migrations/0001_app_users.sql) | `_aigo_app_users` 與 `_aigo_app_user_sessions`，欄位對齊舊平台。 |
| [`scripts/import-users.mjs`](./scripts/import-users.mjs) | 把舊會員匯出檔轉成 `INSERT`。只讀檔和輸出文字，不連線資料庫。 |
| [`smoke.ts`](./smoke.ts) | 用 PGlite 當 PostgreSQL 直接呼叫 Worker，涵蓋匯入、登入、換發與改密碼。 |
| [`wrangler.toml`](./wrangler.toml) | 資料庫綁定、`[vars]` 與必要的 Secret 名稱。 |

## 本機驗證

先把整個範例目錄（含 `.gitignore`）複製到獨立工作目錄，再執行以下指令。需要 Node.js 22 以上和 Bun。

```sh
npm ci --ignore-scripts --no-audit --no-fund
bun smoke.ts
aigo doctor -c wrangler.toml --json
```

只有安裝套件需要存取 npm。`bun smoke.ts` 最後印出 `ok` 和一次舊密碼登入的毫秒數。測試裡的兩個 bcrypt hash 是用舊平台同一個 Python `bcrypt` 套件產生的，分別以 `$2b$` 和 `$2a$` 前綴驗證。

`aigo doctor` 的 `bundle.status` 應為 `ok`。部署包必須含 `node_modules/bcryptjs`，所以部署前一定要先安裝套件。

`aigo dev -c wrangler.toml` 可以確認 Worker 載得起來，以及不讀資料庫的回應：沒帶 token 的 `/me` 回 401、slug 不符回 404、不是 JSON 的請求回 422。本機的 `[[databases]]` 不是真的 PostgreSQL，資料表不存在時查詢也不會報錯，所以登入、註冊這些讀寫資料的行為以 `bun smoke.ts` 為準，部署後再用測試會員核對一次。

## 搬遷步驟

1. **建表**。把 [`migrations/0001_app_users.sql`](./migrations/0001_app_users.sql) 套用到 Worker 綁定的受管 PostgreSQL。先開本機通道，再用 PostgreSQL 用戶端連 `127.0.0.1:15432` 執行。開通道需要本人完成 Passkey 驗證。

   ```sh
   aigo connect --project <專案> --target <資料庫名稱> --port 5432 --listen 127.0.0.1:15432 --step-up
   ```

   指令只印出帳號和資料庫名稱，密碼要到主控台的資料庫頁面顯示。同一個資料庫由多個 Worker 共用時，先查 `_aigo_app_users` 和 `_aigo_app_user_sessions` 是否已存在：語句都帶 `IF NOT EXISTS`，表已存在就不會建立，也不會報錯，Worker 會直接讀寫別人的表。
2. **匯出舊會員**。請有舊平台資料庫權限的人對單一 App 執行，一個 App 一個檔。舊平台的 App 資料代理不提供 `password_hash`，App 自己讀不到。

   ```sql
   SELECT row_to_json(u) FROM (
     SELECT id, tenant_id, custom_app_id, email, password_hash, display_name,
            avatar_url, extra_data, is_active, last_login_at, created_at, updated_at
     FROM public.custom_app_users
     WHERE custom_app_id = '<舊 custom_apps.id>'
   ) u;
   ```

   匯出檔含 Email 與密碼雜湊。只放在執行搬遷的機器上，不要提交到版本控制，匯入完成後刪除。
3. **轉成 SQL 並匯入**。

   ```sh
   node scripts/import-users.mjs --app-id '<舊 custom_apps.id>' users.jsonl > import.sql
   ```

   腳本在標準錯誤輸出印出筆數統計（總數、有密碼、沒有密碼、沒有 Email、已停用），拿它和舊平台的筆數比對。任何一列格式不符就整批停止，不輸出部分結果。`import.sql` 用 `ON CONFLICT (id) DO NOTHING`，重跑不會產生重複資料，也不會覆寫已在新環境改過的資料。會員 `id` 原樣保留，舊資料表裡指向會員的欄位（例如 `customer_custom_app_user_rel.custom_app_user_id`）不必改。
4. **設定**。在 [`wrangler.toml`](./wrangler.toml) 填入 `APP_SLUG`、`LEGACY_APP_ID`、`LEGACY_TENANT_ID` 與 `ALLOWED_ORIGINS`。在專案建立 Secret `APP_AUTH_KEY`，至少 32 個隨機字元，每個 App 用不同的值。Secret 以專案為範圍，建立前先確認沒有同名的鍵。本機開發把它寫進 `.dev.vars`，格式見 [`.dev.vars.example`](./.dev.vars.example)。
5. **部署並驗收**。取得同意後部署，不帶 `--access-gated`。

   ```sh
   aigo deploy --project <專案> --route-host <對外網域> --secret APP_AUTH_KEY
   ```

   少了 `--route-host`，部署會回 `live`，但沒有對外路由，網址回 404。Secret 要在部署前建好：`--secret` 指向不存在的鍵時部署仍會成功，請求進來才失敗。Worker 上線後才補建 Secret 的話，內容不變的重新部署不會重啟 Worker，要連同一項設定變更一起部署。

   用一個測試會員走過登入、`/me`、換發與登出，再比對新舊兩邊的會員筆數。登入回 500 時看 Worker 日誌：`APP_AUTH_KEY must be at least 32 characters` 表示 Worker 讀不到金鑰，或金鑰太短。

Refresh Token 不搬。舊平台簽發的 Access Token 用的是舊平台的金鑰，新 Worker 不接受。切換後每個會員要重新登入一次，請先告知。

## 與舊平台的差異

| 項目 | 舊平台 | 這份範例 |
| --- | --- | --- |
| 驗證失敗的 422 | `detail` 是欄位錯誤陣列 | `detail` 是一句文字 |
| 別的 App 的 Refresh Token | 403 | 401 |
| 註冊時的顯示名稱 | 只擋空字串 | 去除前後空白後才檢查，純空白回 422 |
| 帳號不存在時的登入 | 不計算 bcrypt | 仍計算一次，兩條失敗路徑耗時相近 |
| 已登入請求的身分查詢 | 快取 60 秒 | 每次查資料庫，停用立即生效 |

超過 72 位元組的密碼兩邊都拒絕。`bcryptjs` 本身會截斷超長輸入，範例在呼叫前先擋掉，避免「前 72 位元組相同就算密碼正確」。

## Secret 在哪裡讀

平台 0.1.1 把 `--secret` 參照的值放在 `process.env`，`fetch` 收到的 `env` 只有 `[vars]` 和綁定。範例的 `authKey()` 兩邊都讀，本機 `aigo dev` 搭配 `.dev.vars` 也讀得到，並在每個請求讀寫資料庫之前先檢查金鑰。自己新增需要 Secret 的程式時，照同樣方式讀。

## 寫 SQL 時要注意

`env.DB.query()` 把字串參數宣告成 `text`、整數宣告成 `int8` 再送出，PostgreSQL 不會自動轉成 `uuid` 或 `int4`。`WHERE id = $1` 對 `uuid` 欄位會回「operator does not exist: uuid = text」。範例裡每個 `uuid` 參數都寫成 `$1::uuid`，天數寫成 `$4::int`。新增查詢時照做。`smoke.ts` 的資料庫替身用同一套型別宣告，漏了轉型測試會失敗。

`env.DB.query()` 一次送一個語句，沒有跨語句交易。範例把必須同時成立的寫入放進同一個語句：換發時「找到未撤銷的 token 並撤銷」是單一 `UPDATE ... RETURNING`，改密碼和撤銷全部 Refresh Token 是同一個 CTE。換發的第二步（寫入新 token）若失敗，舊 token 已撤銷，會員需要重新登入。

## 效能

`bcryptjs` 是純 JavaScript。成本 12 的 hash 驗證一次，在 Apple Silicon 筆電的 Node.js 24 上量到約 210 毫秒。部署到平台後，一次登入從用戶端量到 509 到 622 毫秒（2026-12-24，單一測試會員連續 5 次）。登入、註冊與改密碼各做一到兩次，其他端點不做。部署後請在實際環境量一次登入耗時；尖峰登入量高的 App 要另外評估。

## 尚未包含

- **LINE 與其他第三方登入**。沒有密碼的會員（`password_hash` 為空）可以匯入，但登入不了，要另外實作 OAuth 與 `custom_app_user_identities` 的搬遷。
- **管理端**。舊平台的 `/manage/{app_id}/users`（列出、停用、改 Email、重設密碼、刪除）沒有對應端點。
- **登入次數限制**。上線前自行加上，或在平台路由設定限流。
- **跨來源請求**。範例假設前端和 API 同一個網域，沒有回 CORS 標頭。`ALLOWED_ORIGINS` 只用來拒絕名單外的來源。
- **匿名存取**。`allow_anonymous_access` 的 App 要自己決定哪些路由不呼叫 `requireAppUser()`。
