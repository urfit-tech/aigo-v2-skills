# 專案 AI Gateway

## 適用條件

先確認租戶模式、專案與已部署的工作負載。App 的請求使用 Gateway 的供應商金鑰。個人 Claude 或 Codex 訂閱只供已登入的 Bot 執行環境使用。

| 租戶模式 | 可授權的工作負載 | 先決條件 |
| --- | --- | --- |
| Free（`cloud_saas`） | 僅 Worker | 先部署宣告 `[ai]` 的 Worker。無法授權 Service 或 CronJob。 |
| Dedicated（`managed_dedicated`）、自架（`self_hosted`） | Worker、Service、CronJob | Worker 需有 `[ai]` 綁定。Service 和 CronJob 使用平台提供的工作負載身分。 |

只讀取目前設定需要專案 `View`。送出變更預覽與套用時都會檢查專案 `Deploy`、`ReadSecret` 和有效的 AAL3。由本人執行 [Passkey 升階](./accounts.md#登入與進階驗證)。缺少權限時先停止。

平台配發金鑰的專案請使用該專案獲配的 OpenRouter 金鑰。尚未配發時先洽管理員。自架專案使用自己的 OpenRouter 金鑰與帳戶額度。已有金鑰且無需更換時保留原設定，不必重新輸入。

## 選擇操作和單次上限

以下路徑都相對於 `/api/v1/ai/{tenant}/{project}/v1`。額外產生成本的操作必須在該工作負載的 `generation` 逐一授權。

| 操作 | 路徑 | 模型或限制 |
| --- | --- | --- |
| 對話與函式呼叫 | `POST /responses` | 使用現有文字模型授權，支援 JSON 和 SSE。每次傳入所需上下文，`store` 只接受 `false` 或省略 |
| `image` | `POST /images/generations` | `bytedance-seed/seedream-4.5`，回傳一張 Base64 圖片 |
| `music` | `POST /audio/music` | `google/lyria-3-clip-preview`，回傳 MP3 |
| `speech` | `POST /audio/speech` | `stepfun/stepaudio-3-tts`，指定 `input` 和 `voice`，回傳 MP3 |
| `video` | `POST /videos` | `google/veo-3.1`，支援 4、6 或 8 秒 |
| `batch` | `POST /batches` | 支援批次定價的固定文字模型。每批 1 至 16 筆 `/v1/chat/completions`，每筆輸出上限 2,048 tokens，合計上限 8,192 tokens |

## 設定與影響

| 變更 | 預覽時核對的影響 |
| --- | --- |
| 已有 `[ai]` 的 Worker 增減授權 | 更新 Gateway 政策，不會因注入環境變數而重新部署。若需新增 `[ai]`，請先部署更新後的 Worker。 |
| Service 或 CronJob 新增授權、輪替工作負載憑證、修改注入變數名或 Gateway 位置 | 平台須注入或更新環境變數，檢查 `redeploy` 清單。若原本的綁定不完整，也可能重新部署。 |
| 移除 Service 或 CronJob 的授權 | 核對 `revoked`。若要移除已注入的環境變數，同時確認 `redeploy`。 |
| 只改允許的別名或額度 | 工作負載身分、注入設定和現有變數都不變時，可沿用原綁定。以本次預覽為準。 |

模型別名、工作負載可用清單和生成授權要一致。只新增模型別名不會自動授權工作負載。送出推論前先確認操作與費用範圍。

例如，若已將 `poster` 對應到圖片模型，且讓 Worker 使用該別名，可在同一筆授權加入下列欄位。金額單位為百萬分之一美元，單次上限不得超過該工作負載的月上限。

```json
{
  "generation": {
    "poster": { "operation": "image", "max_request_micros": 50000 }
  }
}
```

## 執行步驟

### 設定別名、額度與授權

1. 開啟「專案設定」的 AI Gateway，核對是否啟用、供應商金鑰狀態和專案月上限。新增或選擇模型別名。
2. 選取工作負載，設定允許的別名、工作負載月上限及每分鐘請求數。生成操作另選類型並設定單次上限。若使用 `env.AI.run("default", …)`，請確認已授權 `default`，或將程式改成已授權的別名。
3. 在 App 授權下方檢查呼叫範例。範例會套用所選別名與實際綁定或環境變數名稱。生成操作在勾選類型並設定單次上限後，才會顯示對應範例。切換範例不會送出推論。只要求範例時停在此處。
4. 正式預覽變更，核對重新部署和撤銷清單、費用及到期時間。計畫有效期為 5 分鐘。僅要求預覽時停止。取得明確同意後才套用。

### 查詢工作進度

Worker 可用 `env.AI.images({ model: "poster", prompt: "藍色燈塔" })` 呼叫，其他方法有 `responses`、`speech`、`music`、`videos.create` 和 `batches.create`。影片和批次回傳工作 ID。用原工作負載的身分查詢 `GET /videos/{id}` 或 `GET /batches/{id}`。完成後以 `GET /videos/{id}/content` 取得 MP4。Worker 對應方法為 `videos.get(id)`、`batches.get(id)` 和 `videos.content(id)`。工作 ID 最長保留 24 小時。撤銷授權、替換金鑰或更新政策後，既有 ID 可能失效。

## 成功判定

重新讀取政策，確認目標、別名與額度正確。預覽列出重新部署時，另核對[新版就緒狀態](./diagnostics.md#核對部署收據)。只有取得推論授權時才以該工作負載送出測試請求，核對結果、用量和費用。非同步工作須查到完成狀態。

## 失敗處理

- 找不到 Worker 綁定時，先在設定檔加入 `[ai]` 和所需 binding，確認已部署，再回到工作負載授權。缺少別名或額度時先檢查政策。
- 目標拒絕所有對外連線或使用 CIDR 允許清單時，規劃可能回傳 409。核對對外連線政策與 Gateway 可達性，不要直接放寬限制。
- 預覽過期或設定變動時，重新讀取並規劃。送出前會檢查費率、預留成本及額度。供應商狀態未明時會保留待核對金額，請先查詢狀態，避免重複送出。

### 推論等待時間

AI Gateway 等待模型供應商回傳推論標頭沒有固定時限。收到標頭後，非串流 JSON 須在 90 秒內讀完，SSE 每次等待下一個有效事件最多 90 秒。模型清單、金鑰驗證等查詢仍限 45 秒內收到上游標頭。長時間推論也需確認用戶端、Ingress 和外部代理的逾時設定。
