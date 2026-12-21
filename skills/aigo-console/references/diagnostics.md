# 部署狀態與診斷

## 核對部署收據

用 `aigo deploy` 直接部署 Worker 或以 `--service` 和 `--image` 部署容器時，CLI 會在寫入 Deployment 後查詢最多 10 秒。標準輸出保留原本的 JSON 收據，另以 `rollout.status` 顯示這次部署的狀態。Worker 的 `rollout.bundle_sha256` 可用來核對上傳的部署包，Service 則看 `rollout.image`。

| `rollout.status` | 判讀與處理 |
| --- | --- |
| `live` | 控制器已套用新版，所有副本已更新並就緒。再核對預期路由與應用程式回應。 |
| `progressing` | 仍在更新。到主控台看部署進度，不要重送部署。 |
| `unknown` | 尚無法確認。重新讀取部署、就緒副本和事件。 |
| `paused`、`scaled_to_zero`、`stuck` | 依序表示暫停、零副本與停滯。先核對期望狀態及事件，勿自行恢復或擴容。 |

若收到 `build_runs`，表示建置已排隊。以服務名稱和 `build_id` 比對「建置」分頁或查詢結果中的同一筆紀錄。`status` 為 `succeeded` 且 `auto_deployed` 為 `true` 才表示已寫入部署。若建置成功卻未部署，先看 `error_summary`。寫入後仍要核對新版副本就緒和實際路由。以下範例查詢 `shop` 的 `api`。

```sh
aigo git builds --project shop --service api
aigo logs --project shop --service api --tail 100 --timestamps
```

平台會比對控制器 UID，排除同名舊工作負載的 Pod。建置 Pod 持續 60 秒無法排程時，平台會再次確認並取消仍無法排程的 Job。其他建置逾時為 300 秒。先在建置紀錄區分記憶體不足和排程失敗，修正後再決定是否發起新建置。

CI 指定 `--output json` 時，失敗會在 stderr 輸出 `kind`、`detail`、`next` 和 `retryable`。只有退出碼 75 表示可延遲後有限次重試。上傳或套用已開始時，先核對收據和現況。

## 設定變更與重新啟動

若透過環境變數、`subPath` 或 `subPathExpr` 使用的 ConfigMap 或 Secret 更新後收到 `restartNeeded`，先核對受影響的副本與中斷風險，經同意後在主控台開啟對應的 Service 或 Worker 選單，選擇「重新啟動」。

多個來源共用 projected volume 時，若各來源已列出檔案路徑，單檔或子目錄掛載只會對路徑相符的來源提示重啟。無法判斷實際路徑時仍會提示。

## 未就緒、資源與探針

先比對期望副本、更新副本、就緒副本及事件。磁碟同時掛載到多個節點的錯誤會列出受影響的 Pod。若叢集已建立 NetworkPolicy，且有明確訊號顯示網路政策未生效，叢集診斷會提出警示。

專案診斷會指出 HPA 目標重複或缺少資源請求、PDB 重疊或無法驅逐，以及單寫入磁碟和滾動更新的衝突。當服務網域與負載平衡器名稱解析到不同 IP，服務追蹤會額外比對 CNAME 鏈。Dedicated 網域所有權和租戶 EIP 的驗證條件維持不變。

新建的 Dedicated Worker 預設請求 20m CPU 與 64Mi 記憶體，記憶體上限為 256Mi。新建 Service 有宣告 TCP 連接埠，且沒有自訂就緒檢查時，平台會用該連接埠做 TCP 就緒檢查。匯入 Compose 時，沒有宣告連接埠或只宣告 UDP 的服務會略過預設檢查。若程式先監聽再載入模型，請改用模型載入完成才回傳成功的 HTTP 就緒端點。

建立時可傳入空的 `probes: {}` 停用預設檢查。部署後可用 `set_workload_probe` 指定 `probe_kind: readiness`、`probe: null` 停用。重新部署不會替舊服務補回已移除的就緒檢查。從 Blueprint 建立服務時，若有指定 `probes`，平台只套用其中列出的檢查。匯出再匯入會保留停用狀態。

既有工作負載可在專案診斷中檢查各容器缺少的 CPU 請求量、記憶體請求量或記憶體上限，逐項預覽後套用。主容器的修補建議保留已指定的數值。Free Worker 的 CPU 和記憶體請求量須分別等於上限。多容器無法辨識主容器時只提供提示。就緒檢查的修補建議會比對 Service 選擇器、Pod 標籤和目標 TCP 連接埠。調整前先在服務設定查看同一服務各副本的最高用量、近期記憶體不足紀錄與可用的資源建議。

## 指定執行節點偏好

Dedicated 和自架叢集可在受管 Service 或 Worker 的「設定」開啟「節點偏好」。填入節點的 `kubernetes.io/hostname` 標籤值，選擇「預覽節點偏好」後套用。Kubernetes 仍可選擇其他符合條件的節點。設定及清除偏好都會更新 Pod 範本並觸發滾動部署。請先確認就緒檢查能反映應用程式的啟動狀態。

專案變更計畫也可使用下列操作。將 `preference` 設為 `null` 可清除平台建立的偏好。

```json
{
  "op": "set_workload_node_preference",
  "kind": "service",
  "name": "api",
  "preference": { "hostname": "compute-7" }
}
```

一般重新部署會保留偏好。若其他工具已設定主機名稱偏好，或平台建立的規則已被手動改動，主控台會顯示為唯讀。其他排程規則保持原樣。這項偏好只影響服務執行時的 Pod，建置 Job 有獨立的排程設定。

## 監控與通知

自架環境的叢集管理員完成 AAL3 驗證後，可在「叢集 → 設定」修改顯示名稱、選取歷史用量來源、重新檢查或還原預設值。來源無法選取時，請管理員確認該服務在允許清單中。

「叢集」的節點頁會標示未就緒、記憶體壓力，以及實際記憶體用量達主機容量 85%（警告）或 95%（嚴重）的節點。CPU 或記憶體請求量達可分配量 90% 時，會另外提醒排程空間不足。缺少用量樣本時顯示未知。管理員可從 `GET /api/v1/cluster/nodes` 取得當下的 `thresholds` 和各節點的 `issues`。

節點未就緒時，可從「檢視通知規則與管道」開啟叢集通知。管理員需先安裝監控元件與內建規則，在通知管道選取「節點尚未就緒」，並測試能否收到通知。內建 `AigoNodeNotReady` 規則要求連續 5 分鐘未就緒，短暫重啟可能不會觸發。節點頁上的記憶體用量警示只在主控台顯示。

在「專案設定」的通知管道選取「服務連續 10 分鐘沒有就緒的端點」，可追蹤平台管理的 Service。叢集需更新監控指標元件與內建規則，讓 kube-state-metrics 採集 EndpointSlice。當 Deployment 的期望副本數大於零、Service 已有 EndpointSlice 且所有切片都沒有就緒端點，持續 10 分鐘後會觸發 `AigoServiceNoReadyEndpoints`。縮到零的服務與 Worker 不適用。請先檢查就緒探針和 Service 選擇器。

主控台新增 Alertmanager 郵件通道時預填 `smtp.resend.com:587` 與使用者名稱 `resend`，透過 STARTTLS 寄送。請填寫該通道的 Resend API 金鑰。既有通道保留原設定，切換郵件伺服器時請重新輸入憑證。

## 自架專案終端機

專案終端機預設停用。管理員已設定受信任的映像與隔離環境後，具備 `OpenTerminal` 權限的成員須通過 AAL3 驗證，並核准啟動暫時 Pod。工作階段最長五分鐘，可用 kubectl 讀取本專案的部分資源，或用 Helm 在本機建立、檢查與渲染圖表。

## HTTP、WebSocket 與上傳中斷

Gateway 轉送 Worker、Service 的一般 HTTP 請求或 AI 推論時，等待回應標頭沒有固定時限。Worker 透過 Service Binding 呼叫 `env.SERVICE.fetch()` 時也不設固定的回應標頭期限。若要在用戶端斷線時一併取消呼叫，可傳入 `env.SERVICE.fetch(url, { signal: request.signal })`。

Gateway 與 Service Binding 連往工作負載的 TCP 建連期限為 5 秒。FreeShared 的喚醒代理最多用 60 秒等待工作負載就緒並連上租戶 Gateway，連線建立後，一般 HTTP 工作負載可繼續等待回應。Gateway 的 WebSocket 握手、Bot 和其他控制面請求預設等待回應標頭 30 秒。

Gateway 重啟時會分批結束 WebSocket。收到 `1012` 後，延遲一小段隨機時間再連線。未完整送出的訊框也可能直接中斷。遇到上傳中斷或提早回應時，先核對接收端是否已完成寫入。AI 請求另見[推論等待時間](./ai-gateway.md#推論等待時間)。
