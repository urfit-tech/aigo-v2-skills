# 登入與帳號復原

登入由本人在自己的終端機操作。代理只提供指令、解釋錯誤和核對登入結果。請勿索取密碼、驗證碼、token、重設連結或完整憑證檔。

沿用主流程的 `AIGO_API_URL` 和 v2 CLI 路徑，將範例信箱換成本人的信箱。換終端機時重新匯出相同網址。

本人登入前，依[主流程](../SKILL.md)在專用終端機清除 `AIGO_TOKEN` 和 `AIGO_PASSWORD`。前者會覆蓋登入身分，後者會略過密碼提示。登入後用 `aigo auth whoami` 核對身分。

## 使用通行密鑰

Windows 請自行開啟 CLI 顯示的網址。帳號只有通行密鑰也可以直接登入。

```sh
aigo login --passkey --email dev@example.com
```

由本人核對瀏覽器開啟的主控台網址，輸入自己終端機顯示的 8 個英文字母，再核對租戶和信箱，使用通行密鑰核准。要求在 5 分鐘後失效。若無法自動開啟瀏覽器，加上 `--no-browser`，由本人開啟終端機顯示的連結。請勿轉傳驗證碼或使用他人提供的驗證碼。

若 `aigo login --help` 沒有 `--passkey`，請確認 CLI 版本。若伺服器不支援，請核對主控台網址和伺服器版本。`aigo auth step-up` 只供登入後升階。

## 已有 v2 密碼

```sh
aigo login --email dev@example.com
```

由本人在隱藏提示輸入密碼。密碼中的空白會保留。若終端機無法隱藏輸入，請換終端機或用通行密鑰。按 `Ctrl+C` 即可取消。使用 `--passkey` 時會略過 `AIGO_PASSWORD`，也不能同時指定 `--password`。

登入預設會保存該網址的登入狀態。若出現 `Invalid email or password`，先停止嘗試，核對租戶、信箱和登入方式。舊版能登入不代表 v2 已有密碼。

## 沒有可用的密碼

| 情況 | 本人可以怎麼做 |
| --- | --- |
| 剛搬遷，從未設定 v2 密碼 | 若管理員已核准「首次設定密碼」，依租戶登入頁提示申請設定信。支援此流程的頁面可輸入信箱、留空密碼並送出。若沒有這個選項，請管理員確認帳號啟用方式。 |
| 忘記密碼 | 若登入頁有「忘記密碼」且已驗證復原信箱，請從該處申請。顯示已受理不保證信件已寄出。沒有此選項、未驗證或收不到信時，請管理員協助。 |
| 只用 SSO，尚未註冊通行密鑰 | 先向管理員確認組織允許的登入方式。CLI 目前不提供 SSO 登入。 |
| 啟用時同時填密碼並勾選註冊通行密鑰 | 有些部署可能只完成通行密鑰註冊。請先使用通行密鑰登入。若另外需要密碼，可請另一位有權限的管理員從成員頁簽發重設連結。 |

本人使用管理員提供的連結設定密碼時，若目標是只補上密碼並保留原本的通行密鑰，請勿勾選「註冊通行密鑰」或「清除既有憑證」。沒有其他管理員可協助時，請聯絡租戶的維運窗口。

若部署與 CLI 支援信箱復原，也可由本人改用以下兩步。先申請一次，收到驗證碼後再執行第二行，依提示輸入驗證碼和新密碼。

```sh
aigo auth forgot-password --email dev@example.com
aigo auth reset-password
```

設定完成後重新登入。再用 `aigo auth whoami` 核對身分和租戶。未確認前不要部署。

## 登入後仍顯示不同帳號，或找不到憑證

後續平台指令依序使用 `--token`、`AIGO_TOKEN` 或同一 API 位址的已儲存憑證。空字串或純空白的權杖視為未設定。API 位址的通訊協定名稱和主機名稱不區分大小寫，連接埠和路徑則須相符。若舊檔案對同一位址存了不同權杖，請重新執行 `aigo login` 合併該位址的紀錄。若憑證檔損壞，請先修復檔案，CLI 會保留原檔。

`aigo login` 和首次建立管理員的 `aigo bootstrap` 成功後，終端機會顯示登入身分、租戶和憑證儲存位置。依序檢查 `XDG_CONFIG_HOME`、`HOME`，Windows 最後再檢查 `LOCALAPPDATA`，只採用絕對路徑。對應檔案為 `$XDG_CONFIG_HOME/aigo/credentials.json`、`$HOME/.config/aigo/credentials.json` 或 `%LOCALAPPDATA%\aigo\credentials.json`。沒有可用路徑時不儲存憑證。加上 `--no-save` 可略過儲存，保留原有憑證。

兩個指令都不會使用舊權杖發出登入請求，也不會印出登入權杖。將輸出導向檔案或管線時，JSON 會提供 `status`、`session.principal_id`、`session.tenant_id` 和 `credentials_saved`，儲存成功時另有 `credentials_path`。

本機開發時，將 `AIGO_API_URL` 設為註冊 Passkey 時使用的主控台網址和連接埠，例如 `http://localhost:8080`。若使用本機租戶模擬環境，請保留租戶名稱，例如 `http://acme.localhost:8080`。後續指令沿用相同網址。

macOS 和 Linux 的 `aigo agent` 常駐服務會沿用安裝時設定的絕對路徑 `XDG_CONFIG_HOME`。若已安裝舊版服務，更新 CLI 後請在同一環境重新執行 `aigo agent` 以更新服務設定。
