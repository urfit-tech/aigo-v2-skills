# Worker 部署

## 保留、替換或清除 Secret 參照

先讀取既有鍵名，確認要保留哪些。只在專案中管理值。部署時傳鍵名，勿傳 `KEY=VALUE`。

| 目的 | CLI | API 或 Blueprint 的 `secret_refs` |
| --- | --- | --- |
| 重新部署時沿用現況 | 省略 `--secret` 和 `--clear-secret-refs` | 省略欄位。新建時預設為空 |
| 替換整份清單 | 每個鍵重複一次 `--secret` | 傳入所有要保留的鍵名 |
| 解除所有參照 | 單用 `--clear-secret-refs` | 傳入 `[]` |

只改主控台的 `wrangler.toml` 或部署包時，無需重新指定參照。清除參照會讓 Worker 失去這些環境變數，專案中的 Secret 仍會保留。

例如，原有 `API_KEY`，現在要再加 `SIGNING_KEY`。先確認兩個鍵都存在，預覽要保留的完整清單。以下指令會直接部署，取得同意後才執行。

```sh
aigo deploy --project shop --secret API_KEY --secret SIGNING_KEY
```

若 Deployment 仍有參照，但 Worker 讀不到這些環境變數，可向 `PATCH /api/v1/projects/{project}/services/worker/{name}/settings` 送出完整的 `secret_refs` 鍵名清單。平台會同步執行環境並在需要時重啟 Worker。若回傳 409 並提示執行環境設定遺失或無效，請核對原始專案及現況，確認後再重新部署。

部署後核對[收據及副本就緒狀態](./diagnostics.md#核對部署收據)，用應用程式行為驗證綁定，避免把值寫入日誌。

## 下載已部署的 Worker

確認 `AIGO_API_URL` 和登入身分後，用 `aigo pull` 下載一個 Worker。操作者需要專案的 `View`、`Deploy` 和 `ReadSecret` 權限，以及有效的 Passkey 升階驗證。服務帳號無法下載。

```sh
aigo auth step-up
aigo pull --project shop --worker inventory --outdir ./inventory-copy
```

省略 `--outdir` 時會在目前目錄建立與 Worker 同名的資料夾。目的地已存在時，CLI 會停止。下載過程不執行專案程式或建置指令。

下載內容包含目前部署包裡的檔案，以及讀取當下的 `wrangler.toml`。部署包的 SHA-256 只涵蓋檔案封存。設定可獨立變更，更新期間請等部署完成再下載。若只上傳了編譯後的 JavaScript，原始的 TypeScript 和建置工具仍需向原專案取得。

平台只提供 Secret 鍵名。程式碼或設定裡直接寫入的值仍會保留，執行或分享前請先檢查。重新部署前請核對網域、存取限制與 `--secret` 綁定。單一 Worker 可在檢閱程式和建置指令後，用 `aigo deploy --dry-run -c ./inventory-copy/wrangler.toml` 在本機檢查打包結果。

多個 Worker 合併部署時，`pull` 會保留整個部署包並顯示警告。合併後的 `wrangler.toml` 無法還原各 Worker 的服務綁定。為避免遺漏其他 Worker，`deploy` 和 `--dry-run` 會在建置前停止。請回到原始專案，用 `-c` 依序指定主 Worker 和各個相依 Worker 的設定檔。

## 評估部署包大小

`aigo deploy` 和上傳 API 不設 Worker 單檔或整包的固定大小上限。執行 `aigo doctor -c wrangler.toml --json` 可查看打包檔案數與編碼前的位元組數。實際儲存用量以 JSON 部署包為準，二進位檔案轉為 Base64 後約增加三分之一。租戶的儲存配額與支出上限仍然適用。

部署大型專案時，請確認反向代理允許完整的上傳請求。控制面需要暫存空間來排序檔案、編碼與計算 SHA-256。每個新 Pod 在解包時也需要同時容納部署包和解開的檔案。主控台的入口檔編輯器可編輯最多 96 KiB 的原始碼。

## 設定寄信

Worker 使用專案自己的 `RESEND_API_KEY`，不共用平台金鑰。在 `wrangler.toml` 宣告 `[[send_email]]` 和 `name = "MAIL"` 後，即可呼叫 `env.MAIL.send()`。本機開發將金鑰放在 Worker 的 `.dev.vars` 或 `.env`，如有 `secrets.required` 也需列出該鍵。部署前在專案建立同名 Secret，並把 `RESEND_API_KEY` 加進上方的完整鍵名清單。舊的 `AIGO_EMAIL_SMTP_URL` 不再用於寄信。

寄信、轉寄和回覆使用 [Resend SMTP](https://resend.com/docs/send-with-smtp) 的 `smtp.resend.com:465` 加密連線。寄件網域須已驗證。轉寄時以收信地址寄出，保留原信的回覆地址。
