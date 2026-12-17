---
name: aigo-issue-report
description: >-
  把 AI GO v2（aigo-rs）的疑似平台缺陷或文件缺口回報給 AI GO 開發團隊：回報前六輪自審、
  BDD 格式、使用者同意後才送出，並追蹤開發團隊的回覆。當 aigo CLI、控制面、Worker 執行環境
  的行為與技能文件明文不符，或遇到查不到成因的 5xx 與硬阻斷時啟用此技能。
metadata:
  version: "0.3.0"
---
# AI GO v2 平台問題回報

<!-- aigo-skills:shared:begin -->
> **技能版本 0.3.0**（本區塊由 `scripts/sync_shared.py` 產生，不要手改）。
>
> 1. **更新檢查**：本技能目錄下有 `scripts/check_update.py` 時，開始前先執行 `python scripts/check_update.py`（macOS、Linux 用 `python3`；路徑相對於本技能的目錄，不是目前的工作目錄）。沒有輸出就繼續；回報已更新時重新讀取本檔；其他訊息照訊息寫的做，訊息說可以先繼續就繼續。
> 2. **確認用對技能**：需求符合下列任一列時改用該技能。
>
>    | 要做的事 | 技能 |
>    | --- | --- |
>    | 第一次在這台電腦使用：還沒有可用的 aigo CLI 或登入狀態，或 aigo login 失敗 | `aigo-getting-started` |
>    | 用 CLI 與 kubectl 維運運作中的叢集：診斷、部署、通道、Catalog 匯出套用 | `aigo` |
>    | 在 Linux 主機或既有 Kubernetes 叢集安裝 AI-GO | `aigo-install` |
>    | 查 aigo 指令、旗標與執行前的安全守則 | `aigo-cli` |
>    | 開發、設定或除錯 Worker 與 Bindings | `aigo-worker-guide` |
>    | 決定用 Worker、Container Service、Catalog 範本或 Blueprint | `aigo-worker-vs-service` |
>    | 把舊版 AI-GO Custom App 遷移到 Worker | `aigo-custom-app-migration` |
<!-- aigo-skills:shared:end -->

把平台自身的問題送到 AI GO 開發團隊的 Scrum Board。回報系統獨立部署，不經 AI GO 平台，
平台掛掉時仍可回報。每張卡的標題與內文都會標上 `[AI GO v2]`，與舊版 AI GO 的回報分開。

回報只有這一條管道。不要替使用者到 GitHub 開 issue，包括本技能庫的 repo。

## 1. 什麼時候啟動

符合任一項就自己開始自審，不必先問使用者要不要查：

- 行為與技能文件或 `aigo <指令> --help` 的明文不符。
- `aigo doctor` 全部通過，同一個操作仍然失敗。
- 控制面回 5xx，或錯誤訊息無法從原文解釋。
- 技能文件缺了完成任務必需的資訊（文件缺口也走這裡）。

## 2. 流程

| 步 | 誰 | 做什麼 |
| --- | --- | --- |
| 1 | agent | 走完 [`references/pre-report-self-grill.md`](./references/pre-report-self-grill.md) 的六輪自審，每題留指令與輸出節錄 |
| 2 | agent | 還有「待查」就不報，把自審紀錄交給使用者 |
| 3 | agent | 全部排除後，把摘要拿給使用者（格式見該檔第 3 節），問要不要提交給開發團隊 |
| 4 | 使用者 | 決定送或不送 |
| 5 | agent | 使用者同意才帶 `--user-confirmed` 送出；第一次送出要有回報者信箱與租戶代稱（見第 4 節） |
| 6 | agent | 把 `ticket_id` 告訴使用者，之後用 `show` 查回覆 |

## 3. 怎麼寫

寫行為，不寫解法。四段：

- **情境**：想完成什麼、當時在什麼狀態。
- **操作**：做了什麼（指令、旗標、設定檔的形狀）。
- **結果**：實際發生什麼（狀態碼與錯誤原文的關鍵段落）。
- **預期**：依哪份文件的哪一節應該怎樣。

內文出現技術建議、修法、根因猜測會被拒收。不要貼 token、密碼、Secret 明文、`.dev.vars` 內容；
專案名與網域在送出前讓使用者確認可以外傳。

## 4. 指令

在本技能目錄下執行，只用 Python 標準函式庫：

```sh
python scripts/report_issue.py submit "一句話標題" \
  --given "情境" --when "操作" --then "結果" --expected "預期" \
  --ruled-out-file ruled-out.txt \
  --user-confirmed --email you@example.com

python scripts/report_issue.py list
python scripts/report_issue.py show <ticket_id>
```

- `--email` 只需要給一次，之後存在本機的 `~/.aigo-v2-skills/report_identity.json`。
- 卡片的 `site_key` 是租戶代稱（例：`urfit`、`mogroup`），開發團隊靠它分辨是哪個租戶。依序取用：
  `--site`、環境變數 `AIGO_REPORT_SITE_KEY`、`aigo auth whoami` 的 `tenant_id`、上次用過的值。
  AI GO v2 的租戶 ID 就是租戶子網域的第一段，所以登入 aigo CLI 後不必另外問。
  都取不到時腳本會拒收；這時問使用者租戶代稱，不要猜。送出前把要用的 `site_key` 放進給使用者看的摘要。
- 截圖用 `--image`，可重複，最多 10 張，單張 8MB 以內。
- 被限流（HTTP 429）時腳本不重試，照訊息等待後再送一次，不要連續重送。

## 5. 機制與隱私

- 第一次送出會在回報系統建立一個回報帳號。帳號由回報者信箱與本機隨機產生的秘密衍生，
  AI GO 的 token 與密碼都不會送出。
- 開發團隊在卡片上看得到租戶代稱、回報者信箱、標題、內文與截圖。
- 身分檔刪除或換信箱後會變成另一個回報帳號，`list` 只看得到目前帳號送過的回報；
  舊回報仍在開發團隊那邊。
- 回報系統的網址可用環境變數 `URFIT_TICKET_API` 覆寫（測試用）。
