# 工作負載與租戶維運

先按照[身分與目標確認步驟](../SKILL.md#確認控制面與身分)核對目標。開放或關閉 TCP/UDP 公網埠會改變對外存取，須取得明確同意並由本人完成 AAL3。先查現況，只執行核准的變更，再查一次清單。

## 公網連接埠

```sh
aigo ports list --project shop
aigo ports open --project shop --service game-srv --port 25565 --protocol tcp --step-up
aigo ports close --project shop --service game-srv --port 25565 --protocol tcp --step-up
```

## 移除單一工作負載

核對專案 ID、種類和實際部署名稱，先預覽影響。

```sh
aigo delete worker edge --project shop
```

向使用者說明變更、受影響的路由、警告及風險。取得明確同意後，才在同一指令加上 `--apply` 重新規劃並套用。刪除資料庫可能造成資料遺失。

## 線上日誌、內部安全通道、帳務與市集

只執行本次需要的命令。分享日誌前先遮蔽機密。調整費用上限或安裝 Add-on 前要取得同意。

```sh
# 讀取或串流服務／Worker／資料庫／特定 Pod 日誌（唯讀安全）
aigo logs --project shop --service shop-api --tail 100 --timestamps
aigo logs --project shop --service shop-api --previous
aigo logs --project shop --service shop-api -f
aigo logs --project shop --pod shop-api-7d4b9c-x2k9p --container runner

# 建立通過 AAL3 驗證的本機安全通道以連線內部資料庫或未公開服務
aigo connect --project shop --target main-db --port 5432 --listen 127.0.0.1:15432 --step-up

# 檢視用量帳單與設定月度硬性花費上限（set-cap 需 AAL3）
aigo billing status
aigo billing set-cap --usd 200

# 瀏覽雙軌市集與佈建受管 Add-on
aigo marketplace list
aigo marketplace install-addon --project shop --addon postgres-pro --plan starter
```
