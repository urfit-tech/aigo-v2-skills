# 資料服務與備份

## 連接服務

專案頁的「新增資料庫」支援 PostgreSQL 和 Valkey，「佈建引擎資料庫」支援 MySQL、MariaDB、Percona MongoDB 和 PostgreSQL。各入口只在有可建立的引擎時顯示，並預選可用的引擎。MongoDB Community 僅供檢視。若無權讀取部分資源，清單會保留可讀的資料庫並列出受影響的資源。

- 建立資料庫或檢視現有資料庫時，可一次選取多個工作負載。主控台會避開現有變數名稱，並列出新增的網址和密碼變數。應用程式憑證透過 `secretKeyRef` 引用。
- 建立物件儲存並填寫初始 bucket，或在既有 bucket 選取「連接服務」，即可為各服務設定變數前綴及獨立的讀寫金鑰。金鑰只適用於所選的 bucket，可於存取金鑰清單分別撤銷。
- 匯入 MinIO 時，請在使用憑證的各服務設定 `S3_BUCKET`，或於儲存服務的 `MINIO_DEFAULT_BUCKETS` 設定單一預設 bucket。其他服務的 bucket 選擇不會成為預設授權。

從叢集外連線時，先核對租戶、專案、資料庫及本機連接埠。確認要開啟本機 TCP 通道後執行下列指令。需要升階時，由本人完成 Passkey 驗證。目標可填資料庫名稱或讀寫 Service 名稱。

```sh
aigo connect --project shop --target postgres --listen 127.0.0.1:15432 --step-up
```

省略 `--listen` 只會顯示連線資訊。通道建立後，在本機連到 `127.0.0.1:15432`。若只需要本機存取，無須透過 `aigo ports` 開放公開埠。

## 選擇 PostgreSQL 備份目的地

SelfHosted 與 ManagedDedicated 的 PostgreSQL 和 Valkey 分別由 CloudNativePG 與 Valkey operator 管理。Web 與 CLI 從專案的 `/databases` 讀取狀態與連線描述。PostgreSQL 的備份透過 Barman Cloud plugin 寫到設定的 S3 相容目的地，可依備份或時間點還原成新資料庫。

ManagedDedicated 建立或設定內建 PostgreSQL 時，勾選備份即預選「內建 S3」，預設保留 7 天。系統自動連結租戶的 bucket，毋須填寫金鑰。新資料庫未勾選備份時維持停用。現有排程及外部目的地不會自動切換。API 可在建立時傳入 `"backup": {"destination": "tenant"}`，或在 `configure_postgres_backup` 傳入 `"backup_target": {"destination": "tenant", "retention_days": 7}`。

選用外部 S3 時須提供 HTTPS 端點、bucket 和存取金鑰。外部物件由該服務管理，不計入內建儲存用量。變更外部端點或路徑時請重新提供金鑰。SelfHosted 及另外安裝的引擎沿用各自的外部備份設定。CloudSaas 的受管 PostgreSQL 維持唯讀，寫入請求回應 HTTP 501。

## 確認儲存配額

ManagedDedicated 會將每個資料庫成員的 PVC 容量計入租戶的 2,000 GiB 配額。即使 CloudNativePG 尚未回報所有成員，已建立且屬於該叢集的資料卷也只計算一次。平台依計畫套用後的成員數預留尚未建立的 PVC 容量。同一份計畫先縮容再還原時，新資料庫採用縮容後的成員數。縮容或刪除資料庫後，保留的 PVC 仍占用配額。

租戶的專案備份與 WAL 按 S3 目前可見的物件大小計入上述配額。用量頁分列資料卷與備份。盤點每兩分鐘執行一次，超過十分鐘未更新會顯示未知。用量已滿時無法再啟用內建備份、立即備份或擴充儲存。已啟用的排程與 WAL 歸檔持續運作，實際用量可能超出配額。停用會保留目的地和既有備份。切換目的地或刪除資料庫後，原內建備份按切換或刪除時的保留天數到期，清除後由下次成功盤點釋出配額。切換不會搬移舊資料。

## 切換目的地與還原

切換目的地後，備份頁會列出仍可還原的時段。若原目的地持續歸檔正常，可還原到最後一份基礎備份之後，最晚至預覽時間扣除歸檔延遲。無法確認歸檔時，只保留有備份紀錄佐證的範圍。來源重疊、有缺口或授權過期的時間點無法選取。移除備份紀錄後，歷史來源仍保留的名稱不能重用。

先核對來源、時間點、新資料庫名稱和剩餘配額。取得同意後還原成新資料庫，核對狀態與指定時間點的資料。切換應用程式連線前，先確認新庫的連線及讀寫需求。

套用叢集 S3 目的地或備份計畫時，若部分步驟中斷，API 的 `partial_apply` 會列出已確認的寫入、版本和各步驟狀態。若物件已寫入，後續的憑證副本登記、還原物件歸屬設定或稽核失敗會另列一步。`unknown` 代表尚未確認寫入結果。請先重新整理並核對叢集現況，再決定是否重新規劃。系統不會回滾已完成的寫入。

## 升級 MySQL 或 MariaDB 修補版

MySQL 和 MariaDB 使用目錄認可的映像來源時，資料庫總覽與設定頁會列出同一 `major.minor` 版本線可用的修補版。請先檢閱映像差異和停機提示，單一成員在重啟期間無法提供服務。系統不會自動升級，且會在套用前重新核對物件的 UID 與 resourceVersion。

API 客戶端使用 `image-update/changes` 時，請完整轉交回傳的變更，保留 `intent: "database_image_update"` 供規劃與套用時核對。手動編輯自訂映像可省略 `intent`，並保留 `metadata.uid`、`metadata.resourceVersion` 其中一項或兩項作為版本保護。識別或版本不符時須重新讀取。

## Worker 查詢受管 PostgreSQL

每個 `aigo-worker-host` 程序依租戶、專案實例和 CloudNativePG 資料庫管理連線。同一目標最多使用 20 條連線，每個 Worker 最多使用其中 5 條。Worker 的副本和指向同一資料庫的不同 binding 共用這 5 個名額。憑證更新時，新舊連線池共用上述額度。部署多個 worker-host 副本時，請把各程序的連線上限合併計入資料庫容量。

等待 Worker 名額、資料庫名額和取得連線合計最多 2 秒，逾時回 503 `database connection unavailable`，此時尚未送出 SQL。呼叫端取消已送出的查詢時，主機會等 PostgreSQL 回應並關閉連線，再釋放兩個名額。

若日誌包含 `stage`，`worker` 表示等待 Worker 名額，`pool` 表示等待資料庫連線。持有時間達 2 秒會記錄警告。`cancelled=true` 僅表示呼叫端取消，無法據此判定 SQL 是否生效。涉及寫入時，先查核結果再決定是否重送。

同一專案的並行 RPC 共用一次 Kubernetes 專案快照讀取，快取有效期為 2 秒。每筆請求從加入等待時起最多等 3 秒。若發起讀取的請求取消，接手的請求只使用剩餘時間。逾時回 503 `upstream lookup unavailable`。下一筆請求會重新讀取，平台不會沿用過期快照或自動重送 SQL。
