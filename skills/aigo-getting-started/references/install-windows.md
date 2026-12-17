# 在 Windows x64 安裝 v2 CLI

使用 Windows PowerShell 5.1 或 PowerShell 7。確認 `$env:AIGO_API_URL` 是租戶的 HTTPS 主控台網址。先以 `Get-Command aigo -All` 檢查現有 CLI，若已有 v2，直接用完整路徑。

## 檢查來源

逐步執行。版號應為 `X.Y.Z`。腳本應下載對應版的 `aigo-vX.Y.Z-windows-amd64.exe`，並以 `SHA256SUMS` 核對檔案。若有非預期的 `AIGO_VERSION`、`AIGO_DOWNLOAD_URL` 或安裝路徑設定，先確認用途。

```powershell
$origin = $env:AIGO_API_URL
$request = @{ UseBasicParsing = $true; MaximumRedirection = 0; ErrorAction = 'Stop' }
$latest = Invoke-WebRequest "$origin/cli/latest" @request
if ($latest.StatusCode -ne 200 -or $latest.Content.Trim() -notmatch '^[0-9]+\.[0-9]+\.[0-9]+$') { throw 'Unexpected CLI version' }
$latest.Content.Trim()
$installer = Join-Path $env:TEMP "aigo-$([guid]::NewGuid()).ps1"
Invoke-WebRequest "$origin/install.ps1" @request -OutFile $installer
Get-Content -LiteralPath $installer
```

收到網頁、重新導向、403、404 或非預期腳本就停下，請管理員確認部署是否提供 Windows 版。不要直接執行網路回應或放寬執行原則。

## 選一種安裝方式

先說明目的目錄和 PATH 變動，展示命令，取得同意才執行。

預設寫入 `%LOCALAPPDATA%\Programs\aigo\aigo.exe`，並將目錄加入使用者 PATH。

```powershell
& $installer -ApiUrl $origin
$cli = Join-Path $env:LOCALAPPDATA 'Programs\aigo\aigo.exe'
```

若要保留舊版，選一個空目錄且不修改 PATH。

```powershell
$dir = Join-Path $env:LOCALAPPDATA 'Programs\aigo-v2'
& $installer -ApiUrl $origin -InstallDir $dir -NoModifyPath
$cli = Join-Path $dir 'aigo.exe'
```

## 驗證

```powershell
& $cli --version
& $cli skills list --json
```

核對版號與技能清單。若下載、校驗或執行失敗，停止並回報錯誤。結束時用 `Remove-Item -LiteralPath $installer` 清理本次下載的腳本。

後續沿用完整路徑，例如 `& $cli auth whoami`。確認要更新這支 v2 才執行 `& $cli update`。若提示舊檔仍在使用，等程式結束後只清理提示列出的 `.exe.old`。
