---
name: aigo-getting-started
description: >-
  第一次在這台電腦上使用 AI GO v2 的起手流程：確認部署與模式（線上託管或自管）、確認電腦能不能跑 aigo CLI、
  取得 CLI、確認帳號能用的登入方式（CLI 不能用通行密鑰登入）、登入並核對租戶。
  使用者剛開通或剛從舊版 AI GO 升級、電腦上還沒有可用的 aigo CLI 或登入狀態、
  或 aigo login 失敗時啟用此技能。
metadata:
  version: "0.4.0"
---

# 第一次使用 AI GO v2

<!-- aigo-skills:shared:begin -->
> **技能版本 0.4.0**（本區塊由 `scripts/sync_shared.py` 產生，不要手改）。
>
> 1. **更新檢查**：本技能目錄下有 `scripts/check_update.py` 時，開始前先執行 `python scripts/check_update.py`（macOS、Linux 用 `python3`；路徑相對於本技能的目錄，不是目前的工作目錄）。沒有輸出就繼續；回報已更新時重新讀取本檔；其他訊息照訊息寫的做，訊息說可以先繼續就繼續。
> 2. **確認用對技能**：需求符合下列任一列時改用該技能。
>
>    | 要做的事 | 技能 |
>    | --- | --- |
>    | 用 CLI 與 kubectl 維運運作中的叢集：診斷、部署、通道、Catalog 匯出套用 | `aigo` |
>    | 在 Linux 主機或既有 Kubernetes 叢集安裝 AI-GO | `aigo-install` |
>    | 查 aigo 指令、旗標與執行前的安全守則 | `aigo-cli` |
>    | 開發、設定或除錯 Worker 與 Bindings | `aigo-worker-guide` |
>    | 決定用 Worker、Container Service、Catalog 範本或 Blueprint | `aigo-worker-vs-service` |
>    | 把舊版 AI-GO Custom App 遷移到 Worker | `aigo-custom-app-migration` |
>    | 把疑似平台缺陷或文件缺口回報給 AI GO 開發團隊 | `aigo-issue-report` |
> 3. **疑似平台問題**：不要自行開 GitHub issue，改用 `aigo-issue-report`。
<!-- aigo-skills:shared:end -->

本技能把一台還沒設定過的電腦帶到「CLI 可以用、已經登入、確認是自己的租戶」。
**電腦上還沒有可用的 CLI 或登入狀態時，不管使用者要做的是部署、開發還是搬遷，都先留在這裡**；走完之後再照第 6 節換技能。

標「本人」的步驟由使用者自己做。**密碼、token、重設連結都不經過 agent**：不代填、不請使用者貼進對話、不寫進任何檔案。

> 本技能的內容在 2026-12-16 至 12-17 於正式環境的線上託管租戶上實際走過，沒走到的部分各節另外標明。
> 自管模式只驗過模式判定，其餘步驟沒有實測。

## 0. 先看現況

已經可以用就不必走完。Windows 上這三個指令在 WSL 裡執行（第 2 節）；還不知道租戶網址時先跑前兩個：

```sh
aigo --version
aigo skills list
aigo --api-url <租戶網址> auth whoami
```

| 結果 | 接下來 |
| --- | --- |
| 三個都成功，`whoami` 的 `tenant_id` 是使用者的租戶 | 已就緒，照分流表換技能 |
| 找不到 `aigo` | 從第 1 節開始 |
| 有 `aigo`，但 `aigo skills list` 失敗 | 這支不是 AI GO v2 的 CLI，看第 3 節 |
| `whoami` 回 401 `missing Bearer token or session cookie` | CLI 連得到部署，只是沒有登入，從第 4 節開始 |
| `whoami` 回 `client error (Connect)` | 沒帶 `--api-url`，CLI 連去了本機位址 `http://127.0.0.1:8080` |

## 1. 確認部署與模式

租戶網址是使用者登入主控台時網址列上的那一個。先確認它是 AI GO v2，以及是哪一種模式。這一步不需要登入：

```sh
curl -s <租戶網址>/api/v1/system/mode
```

| 回應 | 意思 | 接下來 |
| --- | --- | --- |
| 200，JSON 的 `mode` 是 `cloud_saas` 或 `managed_dedicated` | **線上託管** | 使用者沒有 kubeconfig，也沒有叢集權限。不要向他要這些；`aigo-install` 不適用 |
| 200，`mode` 是 `self_hosted` | **自管** | 使用者自己維運叢集，`aigo` 與 `aigo-install` 裡用到 kubeconfig 的步驟才適用 |
| 404，內容是 `{"detail":"Not Found"}` | 這個網址是舊版 AI GO，不是 v2 | 本技能庫不適用，停下來告訴使用者，改用舊版的 builder skill |
| 其他（網頁、401、連不上） | 多半不是租戶網址 | 跟使用者確認網址 |

- 在 Windows 的 PowerShell 裡要寫 `curl.exe`，`curl` 在那裡是另一個指令的別名。
- 沒登入時，託管專機也會回 `cloud_saas`。登入之後以 `aigo doctor` 顯示的 `Mode` 為準（第 5 節）。
- 同一個回應裡的 `password_recovery_enabled` 第 4 節會用到，先記下來。

## 2. 這台電腦能不能跑 CLI

| 作業系統 | 做法 |
| --- | --- |
| Linux（x86_64、arm64）、Apple Silicon 的 macOS | 直接使用 |
| Windows | 沒有 Windows 版，走 WSL。先看 `wsl --status`：正常的話，後面每一個 `aigo` 指令都在 WSL 裡執行，專案也放在 WSL 的家目錄底下（例如 `~/projects`）。不要放在 `/tmp`：WSL 停止後裡面的東西會消失。沒有 WSL 時，啟用它需要系統管理員權限，通常要重新開機，`wsl --install` 由**本人**執行 |
| Intel 的 macOS | 不支援，停下來告知 |

現有的專案放在 Windows 這一側時，先問使用者要不要複製一份到 WSL 裡；直接在 `/mnt/c` 底下執行沒有實測過。

本機開發與部署 Worker 另外需要 **Node.js 22.16 以上**在 `PATH` 上。用 `node --version` 確認（Windows 在 WSL 裡查）；
沒有或版本太舊時先說明需要它，要不要安裝、怎麼安裝由使用者決定。只做登入與查看時可以先跳過：

- 沒有 Node.js 時，`aigo doctor -c wrangler.toml` 回 `Node.js 22.16+ binary ('node') not found in PATH or standard locations`。
- 裝了 Node.js 22 之後，`aigo doctor -c`、`aigo dev` 與 Worker 的部署都實測可用。
- 登入、`aigo types`、查看日誌與帳務不需要。

## 3. 取得 CLI

**先看電腦上有沒有同名的舊版工具。** 舊版 AI GO 也有一支叫 `aigo` 的 CLI，兩者預設都裝在 `~/.local/bin`，後裝的會蓋掉先裝的：

- `aigo skills list` 有輸出：是 v2 的 CLI，跳到本節最後的核對。
- `aigo skills list` 失敗，而這支工具認得 `hosted` 子命令（對它下 `--help` 有輸出）：是舊版的。先問使用者這台電腦還要不要用它。要用的話，
  兩支必須放在不同的目錄並用完整路徑呼叫；舊版那一支怎麼搬，照舊版 builder skill 的說明。
  Windows 加 WSL 的電腦不會撞：舊版在 Windows 這一側，v2 在 WSL 裡。

安裝：

1. 確認部署有提供：`<租戶網址>/cli/latest` 要回純文字的版號，`<租戶網址>/install` 要回 shell script。
   任何一個回的不是這兩樣（網頁、403、404），代表這套部署沒有提供 CLI，不必再試安裝。
2. 把下面的指令給使用者看，同意後才執行：

   ```sh
   curl -fsSL <租戶網址>/install | sh -s -- --api-url <租戶網址>
   ```

3. **下載被拒就不再嘗試安裝。** 輸出出現 `returned error: 403` 與 `could not download` 代表 CLI 還沒有公開的下載檔
   （2026-12-17 正式環境是這個狀態），不是使用者的網路或權限問題。
4. 核對：`aigo --version` 跑得起來，`aigo skills list` 有輸出。**不要用版號判斷新舊**，目前每一版都顯示同一個版號；
   要知道某個功能有沒有，看指令在不在（例如 `aigo auth --help` 有沒有 `forgot-password`）。

裝不到時告訴使用者：目前照官方方式裝不到 CLI，要透過他平常聯絡 AI GO 的窗口請團隊提供。不重試，不從別處找安裝檔，不自行編譯。
這是已知的狀況，不必再用 `aigo-issue-report` 回報。
**裝不到 CLI 也繼續做第 4 節**：那一節只是確認帳號的狀態，不需要 CLI，而補上密碼要等別人處理，越早開始越好。
`aigo update` 用的是同一個下載來源，裝不到時它也會失敗。

## 4. 確認帳號能用的登入方式

**CLI 只能用信箱加密碼登入，不能用通行密鑰。** `aigo auth step-up` 會用到通行密鑰，
但它只能替已經登入的 CLI 工作階段提高驗證等級，不能用來登入。

登入之前先問使用者兩件事：啟用帳號時有沒有設定密碼？當時是不是同時勾選了註冊通行密鑰？

> 用設定連結啟用帳號時，**同時填密碼並勾選註冊通行密鑰，密碼不會被設定**，畫面仍然顯示啟用成功
> （2026-12-17 正式環境實際發生；依原始碼與密碼長度無關）。這種帳號只有通行密鑰。

| 帳號的狀態 | 做法 |
| --- | --- |
| 有密碼，也記得 | 直接做第 5 節 |
| 有密碼，忘了 | 第 1 節記下的 `password_recovery_enabled` 是 `true`，而且帳號驗證過復原信箱：在登入頁按「忘記密碼」，本人點信裡的連結設新密碼。其餘情況照下一列 |
| **只有通行密鑰**（沒設過密碼，或啟用時同時勾了通行密鑰） | 自助的方法都用不了：申請重設會回「已受理」，但**不會寄信**；變更密碼要先輸入目前的密碼。請**另一位**管理員在主控台的成員頁替這個帳號簽發**重設**連結（管理員不能替自己簽發，「邀請」連結會被拒絕）。兌換時**只填密碼**（至少 10 碼）、**不要勾選註冊通行密鑰**、**不要勾選清除既有憑證**（勾了原本的通行密鑰會被清掉） |
| 租戶沒有第二位管理員，或本人不想設密碼 | 還有服務帳號 token：本人用通行密鑰登入主控台，完成進階驗證後建立服務帳號並簽發 token，自己設到環境變數 `AIGO_TOKEN`。CLI 這時是以服務帳號的身分操作，不是本人。要不要走這條路由使用者決定 |

- 簽發重設連結與建立服務帳號，都需要有成員管理權限並完成進階驗證的管理員。使用者自己不是管理員時，請租戶的管理員替他簽發。
- 重設連結等同憑證，拿到的人就能替帳號設定登入方式，不要請使用者貼進對話。
- 上表後三列的做法依原始碼整理。重新設定密碼後可以用 CLI 登入，2026-12-17 在正式環境確認過；
  重設連結兌換時的各個選項與服務帳號 token 沒有逐項實測。

## 5. 登入與核對

1. **登入（本人輸入密碼）。** 本人在終端機執行：

   ```sh
   aigo --api-url <租戶網址> login --email <信箱>
   ```

   Windows 要在 WSL 的終端機裡執行；Windows 這一側的終端機不能隱藏輸入，CLI 會直接報錯。
   回 `Invalid email or password` 時**不要重試**，回到第 4 節：最常見的原因是帳號根本沒有密碼。
2. **核對身分。** agent 執行：

   ```sh
   aigo --api-url <租戶網址> auth whoami
   ```

   確認 `tenant_id` 是使用者的租戶（線上託管時等於租戶網址的第一段），並把 `roles` 告訴使用者。
   剛登入的 `aal` 是 1；開通道、開關連接埠、調整花費上限前要 `aigo auth step-up`，由本人在瀏覽器用通行密鑰完成。
3. **核對環境。** 線上託管**不要帶 `--context`**，帶了會在 Kubeconfig 這一項失敗：

   ```sh
   aigo --api-url <租戶網址> doctor --output json
   ```

   線上託管的正常結果：控制面連得到並顯示模式、登入狀態有效、看得到專案數量；叢集相關的檢查顯示略過；
   沒有裝 kubectl 會有一則提醒。這些都不用處理。
4. 之後不想每次帶 `--api-url`，設環境變數 `AIGO_API_URL`。登入狀態存在 `~/.config/aigo/credentials.json`，以網址為鍵。

## 6. 走完之後

先問清楚使用者手上的東西是什麼，再換技能：

| 使用者要做的事 | 換到 |
| --- | --- |
| 把舊版 AI GO 上的 App 搬過來（剛升級的使用者說「這個專案」，多半是這一種，先問） | `aigo-custom-app-migration` |
| 新的專案，還沒決定用哪一種工作負載 | `aigo-worker-vs-service` |
| 開發或除錯 Worker | `aigo-worker-guide` |
| 部署、查看日誌等 CLI 操作 | `aigo-cli` |
| 自管的叢集安裝與維運 | `aigo-install`、`aigo` |

線上託管的租戶登入後，下列唯讀指令在正式環境實測可用，可以先用它們確認狀況：

```sh
aigo billing status
aigo templates list
aigo components list
aigo marketplace list
aigo ports list --project <專案>
aigo logs --project <專案> --service <名稱> --tail 100 --timestamps
aigo deploy --project <專案> --export-blueprint
```

CLI 沒有列出專案名稱的指令，`aigo doctor` 只顯示數量。專案名稱請使用者從主控台看，不要猜。

## 7. 從舊版 AI GO 過來

舊版的 builder skill 發現租戶已經在 v2 時，會停下來並把使用者請到這裡。從第 0 節開始走即可，另外留意：

- **網址通常沒有變。** 升級是把原本的租戶網址指到 v2，使用者可能不知道平台已經換了。
- **兩代的技能可以同時裝。** 用哪一邊看租戶網址：第 1 節的指令回 200 用本技能庫，回 404 用舊版的 builder skill。
  同一台電腦服務多個租戶時，每個租戶各自判斷。
- **舊版的密碼不會帶過來。** 帳號在 v2 可能沒有密碼，見第 4 節。
- **兩代的 CLI 同名**，見第 3 節。
- **專案目錄分開。** 兩代都會在專案目錄下建立 `.aigo/`，內容不同；v2 的專案另開目錄。登入狀態各存各的，互不影響。
- App 與資料的搬遷看 `aigo-custom-app-migration`。

## 停下來問

- 模式判定的結果不是預期的三種之一，或使用者說的網址與實際回應對不上。
- 需要啟用 WSL、安裝 Node.js 或安裝 CLI：先說明要做什麼，同意後才做。
- CLI 裝不到（第 4 節仍然照做）、帳號沒有密碼而且找不到第二位管理員：這些不是在這台電腦上能解決的，說明狀況後請使用者聯絡 AI GO 團隊。
- 任何要經手密碼、token 或重設連結的要求：說明這些必須由本人處理。

本技能沒有寫到的錯誤訊息，查 `aigo-cli` 技能的錯誤對照表（`references/errors-and-next-steps.md`）。
