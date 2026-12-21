# 專案 AI Gateway

## 設定別名、額度與授權

在專案設定加入模型別名，設定專案與各工作負載的月上限，再指定可用的別名和每分鐘請求數。Worker 使用 `env.AI` 綁定，Service 和 CronJob 使用平台提供的工作負載身分。個人 Claude 或 Codex 訂閱留在已登入的 Bot 執行環境。App 的請求使用 Gateway 的供應商金鑰。

在各 App 的授權下方可查看呼叫範例。範例會套用選取的模型別名、Worker 綁定或 App 環境變數名稱。勾選圖片、語音、音樂、影片或批次並設定單次上限後，才會出現對應的範例。切換範例不會送出推論。

先核對專案、工作負載、模型別名與額度。只要求提供範例時，停在範例預覽。實際推論可能計費，先確認使用者授權的操作與金額。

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

例如，若已將 `poster` 對應到圖片模型，且讓 Worker 使用該別名，可在同一筆授權加入下列欄位。金額單位為百萬分之一美元，單次上限不得超過該工作負載的月上限。

```json
{
  "generation": {
    "poster": { "operation": "image", "max_request_micros": 50000 }
  }
}
```

## 查詢工作進度

Worker 可用 `env.AI.images({ model: "poster", prompt: "藍色燈塔" })` 呼叫，其他方法有 `responses`、`speech`、`music`、`videos.create` 和 `batches.create`。影片和批次回傳工作 ID。用原工作負載的身分查詢 `GET /videos/{id}` 或 `GET /batches/{id}`。完成後以 `GET /videos/{id}/content` 取得 MP4。Worker 對應方法為 `videos.get(id)`、`batches.get(id)` 和 `videos.content(id)`。工作 ID 最長保留 24 小時。撤銷授權、替換金鑰或更新政策後，既有 ID 可能失效。

送出前會檢查費率、預留成本及額度。供應商狀態未明時會保留待核對金額，請先查詢狀態，避免重複送出。

## 推論等待時間

AI Gateway 等待模型供應商回傳推論標頭沒有固定時限。收到標頭後，非串流 JSON 須在 90 秒內讀完，SSE 每次等待下一個有效事件最多 90 秒。模型清單、金鑰驗證等查詢仍限 45 秒內收到上游標頭。長時間推論也需確認用戶端、Ingress 和外部代理的逾時設定。
