# Catalog 與自管控制面

線上託管租戶可透過控制面查詢範本和元件。以下需要 `kubectl` 的步驟只適用於有叢集權限的自管環境。

## 匯出與套用 Catalog v3 應用範本 / 基礎設施元件

所有透過 `kubectl` 的叢集寫入都必須遵循 **單次匯出成檔 → Server-Side Diff 交由使用者審閱同意 → 以對應 `--field-manager` Server-Side Apply 同一份檔案**：

1. **先查詢清單與必填欄位**（勿猜測參數或版本）：
   ```sh
   aigo templates list --json
   aigo components list --json
   ```
2. **單次匯出成檔並保留**。在新的私人目錄操作，每次匯出都會產生新的隨機密碼。只保留成功且非空的檔案，匯出失敗就停止並清掉不完整的檔案。沿用舊檔前須確認目標和內容。
   ```sh
   umask 077
   aigo templates export wordpress --project shop --domain blog.example.com --cluster-issuer letsencrypt --set adminEmail=ops@example.com > wordpress.yaml
   aigo components export cert-manager --format helmchart > cert-manager.yaml
   ```
   - 保留元件匯出檔中的 `Namespace`（含 `aigo.dev/platform: "true"` 與 Pod Security 標籤），切勿手寫 `kubectl create namespace`。
   - 若元件匯出同時含有 Chart 與該 Chart 安裝後才存在的自訂資源（如 `ClusterIssuer`），先拆出基礎物件套用並以 `kubectl wait --for condition=established crd/<name> --context <ctx>` 等待 CRD 就緒，再套用剩餘自訂資源。
3. **逐檔執行 Server-Side Diff**。結束碼 0 表示沒有變更，1 才需遮蔽機密並交由使用者審閱。其他結束碼代表比對失敗，立即停止。目標或檔案有變動時重新比對並取得同意。
   ```sh
   kubectl diff --server-side --field-manager aigo-catalog --context prod -f wordpress.yaml
   kubectl diff --server-side --field-manager aigo --context prod -f cert-manager.yaml
   ```
4. **使用者同意後套用同一份檔案並重新診斷**（若遇欄位擁有權衝突，停下詢問，**絕不自行加上 `--force-conflicts`**）：
   ```sh
   kubectl apply --server-side --field-manager aigo-catalog --context prod -f wordpress.yaml
   aigo doctor --context prod --output json
   ```

## 透過控制面 API 建立首位管理員 (`bootstrap`)

先確認已安裝的自管控制面網址及對應的 Kubernetes context。PowerShell 用 `$env:AIGO_API_URL = 'https://team.example.com'` 取代 `export`。

```sh
export AIGO_API_URL='https://team.example.com'
aigo doctor --context prod --output text
curl -qfsS "$AIGO_API_URL/api/v1/system/mode"
```

確認回應的 `mode` 為 `self_hosted` 且 `needs_bootstrap` 為 `true`，缺值或不符就停止。取得同意後，由本人在設定相同網址的終端機建立首位管理員，並核對租戶和身分。

```sh
aigo bootstrap --email admin@example.com --tenant-name acme --save
aigo auth whoami
```

## 用腳本套用單一範本

[自管叢集 Catalog 部署](../examples/catalog-template-rollout.sh) 需要 `AIGO_API_URL` 和 `KUBE_CONTEXT`。先確認兩者指向同一環境。重新執行時，核對已匯出檔案的專案、網域及內容後才設 `REUSE_EXPORT=true`。改用新參數時另指定空的 `OUT_FILE` 路徑。
