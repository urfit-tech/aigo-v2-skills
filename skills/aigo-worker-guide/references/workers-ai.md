# 設定 Workers AI 與驗證佇列摘要

## 適用條件

`[ai]` 讓 Worker 取得程式介面。部署後仍須在專案 AI Gateway 設定供應商、模型別名與工作負載授權。先核對目標 Worker 的實際名稱及綁定名稱。以下以 [task-hub 設定檔](../examples/fullstack-d1-queues/wrangler.toml)為例。

```toml
[ai]
binding = "AI"
```

## 選擇執行環境

| 環境 | 設定與判斷 |
| --- | --- |
| 離線測試 | 模擬 `env.AI.run` 回應，不傳送真實資料或產生費用。 |
| 本機直接連供應商 | 在未納入版本控制的 `.dev.vars` 設定 `OPENROUTER_API_KEY`，或 `AIGO_AI_BASE_URL` 和 `AIGO_AI_API_KEY`。模型名須可由供應商辨識，或以 `AIGO_AI_MODELS` 對應。 |
| 已部署的 Worker | 先部署含 `[ai]` 的 Worker，再由專案 AI Gateway 授權。Free 僅支援 Worker。正式預覽和套用都需要專案 `Deploy`、`ReadSecret` 和有效的 AAL3。 |

## 設定與影響

- [程式範例](../examples/fullstack-d1-queues/src/index.ts)以 `env.AI.run("default", …)` 產生文字摘要。`default` 是範例使用的名稱，不保證已存在。可建立同名文字模型別名並授權此 Worker，或將程式改成已獲授權的別名並重新部署。
- 本機使用 `default` 時，可將 `AIGO_AI_MODELS` 設為 `{"default":{"model":"provider/model","task":"text","shape":"openai"}}`，換成供應商接受的模型 ID。本機對應不會授予線上權限。
- 佇列會把標題與備註傳給模型。測試前先確認可傳送的內容、請求數和費用。只查設定時不建立任務，也不送推論。

## 執行步驟

1. 在範例的目標 D1 依序套用[初始資料表](../examples/fullstack-d1-queues/migrations/0001_init.sql)與[待送欄位](../examples/fullstack-d1-queues/migrations/0002_summary_outbox.sql)。[本機測試](./development.md#檢查-d1-和部署包)只影響本機。
2. 線上使用時，先[核對控制面與身分](../SKILL.md#連線到平台前)，確認已部署的 Worker 含 `[ai]`。在「專案設定 → AI Gateway」確認已啟用、供應商金鑰狀態和專案月上限。使用專案獲配的 OpenRouter 金鑰，自架專案則由本人在受信任的畫面設定自備金鑰。
3. 選擇文字模型別名，在工作負載授權中勾選該 Worker 可使用的別名，核對每分鐘請求數和月上限。只預覽時停在變更清單。取得明確同意後才套用，重新讀取政策確認。
4. 取得推論授權後，以測試資料呼叫 `POST /api/tasks`。傳入 `title` 與選用的 `notes`，用唯一的 `Idempotency-Key`（1 至 128 個字元，建議 UUID）。保留回傳的任務 ID。

## 成功判定

`201` 僅確認任務已寫入 D1。另查同一筆任務的 `summary`、佇列處理結果和 Gateway 用量。程式讀取 `choices[0].message.content`，內容缺漏時會沿用標題，因此還要核對模型是否確實產生預期摘要。

## 失敗處理

- 模型呼叫失敗時，先檢查別名、授權、額度和連線政策。拒絕對外連線或僅允許特定 CIDR 時，規劃可能回傳 409。先核對 Gateway 可達性。
- 佇列無法收件時，排程每五分鐘補送最多十筆 `summary_pending = 1` 的任務。已收件但消費失敗時，範例要求延後 30 秒重試，`max_retries = 3`。再失敗時檢查日誌與 `task-summaries-dlq`，先核對費用和既有結果。
- 重送相同請求須沿用原鍵和內容。同一使用者以相同鍵提交不同內容會收到 409。匿名請求共用鍵的作用域。
