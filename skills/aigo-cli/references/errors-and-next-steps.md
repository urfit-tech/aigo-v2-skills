# 看到什麼訊息，下一步做什麼

`aigo` 指令失敗、或印出看不懂的警告時先查這份表。表裡**只收實際重現過的訊息**（2026-12-17，正式環境的線上託管租戶，CLI 0.1.0）；
查不到對應的列時，照下面的通則處理，不要猜。

## 目錄

- 通則：怎麼處理、怎麼對使用者說
- 1. 連線與登入
- 2. 需要通行密鑰再確認的動作
- 3. 專案與工作負載
- 4. 環境檢查（`aigo doctor`）
- 5. Worker 的設定與本機檢查
- 6. 部署 Worker
- 7. 安裝 CLI
- 8. 還沒有實測的狀況

## 通則：怎麼處理、怎麼對使用者說

1. **先說發生了什麼，再說下一步**。原始訊息附在後面，不當開頭。指令的旗標、狀態碼、內部代號不放在給使用者的句子裡，使用者問起再說明。
2. **分清楚三種下一步**：agent 可以自己做的；要使用者同意才做的；只能由使用者本人做的
   （輸入密碼、用通行密鑰核准、付費與方案的決定、設定 DNS）。最後一種要明講，並說在哪裡做。
3. **被拒絕、額度用盡、平台自身的錯誤，都不要重試，也不要換方法繞過**。停下來說明。
4. **每次回報都以下一步結尾**：使用者要做什麼、agent 接著會做什麼，或已經完成。

例：不說「回傳 403，需要先執行 step-up」；說「這個操作需要你本人用通行密鑰再確認一次。請打開這個網址、輸入這組代碼並核准，完成後跟我說，我會接著做。」

## 1. 連線與登入

| 看到的訊息 | 意思 | agent 下一步 | 本人要做的事 |
| --- | --- | --- | --- |
| `aigo: command not found` | 這台電腦還沒有 AI GO 的指令工具 | 改走 `aigo-getting-started` 技能，不要自己找安裝方式 | 依該技能的步驟 |
| `error: client error (Connect)` | 連不到指定的 AI GO。最常見的原因是沒有帶 `--api-url`，指令連去了這台電腦自己（`http://127.0.0.1:8080`）；也可能是網址打錯或網路不通 | 確認每個指令都帶了 `--api-url <租戶網址>`，或已設定 `AIGO_API_URL`；再確認網址 | 提供租戶網址 |
| 401，`missing Bearer token or session cookie` | 連得到，但還沒有登入 | 請使用者登入，完成後用 `aigo auth whoami` 確認 | 在終端機執行 `aigo --api-url <租戶網址> login --email <信箱>` 並輸入密碼（登入狀態預設會存下來，不必另外加 `--save`） |
| 401，`missing or invalid Bearer token` | 登入狀態無效：過期，或環境變數 `AIGO_TOKEN` 設了不對的值 | 先看有沒有設 `AIGO_TOKEN`；沒有就請使用者重新登入 | 重新登入，或修正自己設定的 token |
| `password must not be empty (pass via stdin or AIGO_PASSWORD)` | 登入指令是在沒有終端機的地方執行的，沒辦法輸入密碼 | 不要代填密碼，也不要請使用者把密碼貼進對話。請使用者自己在終端機執行登入指令 | 在終端機執行登入並輸入密碼（Windows 在 WSL 的終端機裡） |
| `Invalid email or password`（訊息文字依原始碼，沒有重現） | 信箱或密碼不對。帳號也可能根本沒有密碼 | **不要重試**，連續嘗試會被暫時鎖住。照 `aigo-getting-started` 第 4 節確認帳號有哪些登入方式 | 視帳號狀態而定 |

## 2. 需要通行密鑰再確認的動作

開通道、開關連接埠、調整花費上限等動作，要本人用通行密鑰再確認一次，確認後 5 分鐘內有效。

| 看到的訊息 | 意思 | agent 下一步 | 本人要做的事 |
| --- | --- | --- | --- |
| 403，`… requires AAL3 passkey verification (5-minute window)`，後面接 `Hint: AAL3 passkey verification is required. Run 'aigo auth step-up' …` | 這個動作需要本人再確認一次 | 執行 `aigo --api-url <租戶網址> auth step-up --no-browser`。agent 的環境開不了瀏覽器，所以加 `--no-browser`；指令會**先印出代碼與網址，然後停在那裡等核准**（預設等 300 秒），要用能邊執行邊讀輸出的方式跑，不要等它結束才讀 | 見下一列 |
| `AAL3 passkey verification required (expires <時間>):` 接著 `Enter verification code: <代碼> at <網址>` | 確認流程已經開始，在等本人核准 | 把代碼與網址交給使用者，等他說完成之後，再重跑原本的指令 | 在自己的裝置打開網址、輸入代碼、用通行密鑰核准 |
| `error: timed out waiting for browser AAL3 step-up approval` | 等待核准的時間到了 | 先確認使用者準備好了，再重新開始一次 | 準備好通行密鑰後再開始 |

使用者說他沒有通行密鑰時先停下來：這個狀況沒有實測，註冊要在主控台由本人處理。

## 3. 專案與工作負載

| 看到的訊息 | 意思 | agent 下一步 | 本人要做的事 |
| --- | --- | --- | --- |
| 404，`project '<名稱>' not found` | 沒有這個專案，或這個帳號看不到它 | 不要猜名稱。CLI 沒有列出專案名稱的指令，請使用者從主控台確認 | 提供正確的專案名稱 |
| 404，`no active pods found for workload '<名稱>'`（`aigo logs`） | 這個專案裡沒有叫這個名字、而且正在執行的服務 | 請使用者確認服務名稱；名稱正確時，代表它目前沒有在執行 | 提供正確的服務名稱 |

## 4. 環境檢查（`aigo doctor`）

每一項檢查都有摘要與下一步（文字輸出的 `Next step`，JSON 輸出的 `hint`），逐項用白話轉述。線上託管的租戶另外留意：

| 看到的結果 | 意思 | agent 下一步 |
| --- | --- | --- |
| `Kubeconfig` 失敗：`Requested kubeconfig context '<名稱>', but ~/.kube/config was not found` | 指令帶了 `--context`，但線上託管的租戶沒有 kubeconfig | 拿掉 `--context` 重跑，不要向使用者要 kubeconfig |
| `Local toolchain` 提醒：`kubectl was not found on PATH` | 這台電腦沒有 kubectl | 線上託管用不到，不必處理也不必安裝 |
| 叢集相關的幾項顯示略過 | 沒有 kubeconfig 時這些檢查不會執行 | 線上託管的正常結果，不必處理 |

## 5. Worker 的設定與本機檢查

| 看到的訊息 | 意思 | agent 下一步 | 本人要做的事 |
| --- | --- | --- | --- |
| `worker manifest 'wrangler.toml' not found`（`aigo doctor -c`） | 這個資料夾裡沒有 Worker 的設定檔 | 確認資料夾對不對，或用 `-c <路徑>` 指定。要部署的其實是容器服務時，改看 `aigo-worker-vs-service` | 確認要部署的是哪一種 |
| `error: No such file or directory (os error 2)`（`aigo types`） | 同上。`aigo types` 找不到設定檔時只會顯示這一行 | 同上 | 同上 |
| `unsupported wrangler configuration fields: <欄位>` | 設定檔裡有 AI GO 不支援的項目 | 對照 `aigo-worker-guide` 的不支援清單，向使用者說明每個欄位原本的用途與替代做法，同意後再移除或改寫 | 決定替代做法 |
| `<檔案> is stale; run aigo types` | 設定改過了，型別宣告檔要重新產生 | 執行 `aigo types` | 無 |
| `Node.js 22.16+ binary ('node') not found in PATH or standard locations` | 本機檢查、開發與打包需要 Node.js 22.16 以上，這台電腦沒有 | 說明需要它；要不要安裝、怎麼安裝由使用者決定（Windows 裝在 WSL 裡） | 同意並安裝 |

## 6. 部署 Worker

| 看到的訊息 | 意思 | agent 下一步 |
| --- | --- | --- |
| `Warning: restart needed for workloads: Deployment/<名稱>`（改了程式後重新 `aigo deploy`） | 實測**不需要另外重啟**：新版約 5 秒後自動上線 | 不要去找重啟的方法，也不要重新部署。用 `aigo logs --project <專案> --service <名稱> --tail 20 --timestamps` 看啟動訊息 `aigo-worker-ready` 的時間是不是在這次部署之後 |
| 部署輸出的 `changes` 是空的 | 內容和線上的一樣，平台沒有做任何變更 | 不是失敗。確認是不是忘了存檔，或在別的資料夾執行 |
| `! Workers AI needs an API key for … Set AIGO_AI_API_KEY or OPENROUTER_API_KEY in .dev.vars or the environment`（`aigo dev`） | 本機開發時 AI 功能需要自己的金鑰，沒設之前 `env.AI.run()` 會失敗，其他功能不受影響 | 用不到 AI 就不必處理。用得到時請使用者自己把金鑰放進 `.dev.vars`，不要請他貼進對話 |

## 7. 安裝 CLI

| 看到的訊息 | 意思 | agent 下一步 |
| --- | --- | --- |
| `curl: (22) The requested URL returned error: 403` 接著 `aigo install: could not download <網址>` | CLI 還沒有公開的下載檔，不是網路或權限的問題 | 不重試、不從別處找安裝檔、不自行編譯。照 `aigo-getting-started` 第 3 節處理 |

## 8. 還沒有實測的狀況

下列狀況的訊息文字沒有重現過，所以沒有列進表裡。遇到時照通則處理，並把完整的原始訊息給使用者看：

- 帳號沒有這個動作的權限。不要重試，用 `aigo auth whoami` 確認登入的帳號與角色，請使用者找租戶的管理員。
- 方案不包含某個功能、這個月的花費到達上限。停下來說明；調高上限的金額必須由使用者明確指定。
- 部署或變更進行到一半失敗、指令逾時。不要馬上重新部署，先用 `aigo logs` 與 `aigo doctor` 確認實際的結果。
- 平台回 5xx，或任何無法從訊息解釋的錯誤。不要重試會寫入的指令，改用 `aigo-issue-report` 技能，自審後詢問使用者要不要回報。
- 打包超過大小上限、相依套件沒有安裝、kubectl 套用時的衝突、自管安裝過程的錯誤。
