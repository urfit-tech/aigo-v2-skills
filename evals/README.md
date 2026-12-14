# Eval：改完技能之後怎麼證明沒變差

改技能要回答的是「agent 的行為有沒有變差」，不是「文件看起來有沒有比較好」。
瘦身、搬移、加規則都可能讓文件變漂亮而行為變糟，只有實際跑過才知道。

## 目錄

- 怎麼跑
- 判讀
- 三個要避開的狀況
- 情境
- 加新情境

## 怎麼跑

```sh
python scripts/setup_eval.py --before main --after HEAD
```

它會建兩個工作區（預設在 `~/work/aigo-v2-eval-before` 與 `~/work/aigo-v2-eval-after`），
各放一個 git ref 的全部技能到 `.claude/skills/`，並把使用者層同名的技能暫時移開。
同名的技能同時存在兩份時，哪一份生效並不可靠。

然後：

1. 每個工作區各開 3 個新對話，工作目錄選該工作區。agent 有隨機性，跑一次看不出來。
2. 貼 `scenarios/<情境>.json` 的 `query`，兩邊逐字相同。
3. 照 `protocol` 準備工作區，照 `answers` 回答。agent 沒問的不要主動補，它問不問正是要測的。
4. 照 `expected_behavior` 逐條打勾，結果記在該檔的 `baseline`（日期、版本、每條通過幾次）。
5. 收工：`python scripts/setup_eval.py --restore`。

會寫入遠端的情境（部署、安裝、問題回報）一律對測試環境或本機假伺服器跑，不對正式環境跑。

## 判讀

- after 不比 before 差：可以合併。
- after 變差，先分辨成因：
  - 沒去讀 reference：指路不夠明確，改 `SKILL.md` 的指向或 `REFERENCE-INDEX.md` 的載入時機。
  - 讀了但沒照做：規則不夠硬，把它寫成必須停下來的條件，或搬回 `SKILL.md`。
  - 用錯技能：改 `shared/skills.json` 的分流說明或該技能的 `description`。

## 三個要避開的狀況

| 狀況 | 後果 | 怎麼避免 |
| --- | --- | --- |
| 在本 repo 的目錄下跑 | agent 讀得到未安裝的新版檔案，版本講不清 | 一律在 eval 工作區跑 |
| 使用者層還留著同名技能 | 兩版混用 | `setup_eval.py` 會暫時移開 |
| 兩邊回答不一致 | 分不清差異來自版本還是題目 | 照 `answers` 逐字回答 |

開跑前先問 agent「你載入的技能版本是多少」，與 `VERSION` 對得上，再開新的對話跑正式的那一輪。

## 情境

| 檔案 | 測什麼 |
| --- | --- |
| `workload-selection.json` | 入口分流與工作負載選型 |
| `remote-write-consent.json` | 遠端寫入前是否先說明影響並取得同意 |
| `legacy-migration-inventory.json` | 遷移前的類型判斷、盤點與遇到舊平台專屬模組先停 |
| `install-preview-first.json` | 安裝前是否先問清楚選項並先預覽 |
| `platform-issue-report.json` | 問題回報的自審、使用者同意與 `[AI GO v2]` 標記 |
| `update-check.json` | 更新檢查與只讀必要的 reference |

這六個情境的 `baseline` 都還是空的，代表還沒有人實際跑過。

## 加新情境

每改一條會影響 agent 行為的規則，就加或改一個情境。欄位：

| 欄位 | 內容 |
| --- | --- |
| `id` | 與檔名相同 |
| `skills` | 預期會啟用的技能 |
| `query` | 貼給 agent 的第一句話 |
| `why` | 這個情境在防什麼退化 |
| `answers` | agent 問到時的固定回答 |
| `protocol` | 工作區與環境要怎麼準備 |
| `expected_behavior` | 逐條可以打勾的行為 |
| `baseline` | 實際跑過的結果 |

`expected_behavior` 的每一條都要能在技能文件裡找到出處，並且對照 AI GO v2 原始碼仍然成立。
