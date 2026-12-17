# 在 Windows x64 安裝 v2 CLI

用 Windows PowerShell 5.1 或 PowerShell 7。先用 `Get-Command aigo -All` 查路徑。已有可用的 v2 就沿用完整路徑。

請使用者確認 `$env:AIGO_API_URL` 是租戶的 HTTPS 網址，只含協定、主機和連接埠。以下擇一，先展示命令、安裝位置和 PATH 變動，取得同意才安裝。

## 建議直接下載 EXE，保留舊版

在 `Restricted` 下也能直接貼進互動式 PowerShell。安裝到 `%LOCALAPPDATA%\Programs\aigo-v2\aigo.exe`，請使用空目錄或新目錄。不改 PATH 或執行原則。

```powershell
$cli = $null
$cli = & {
    $ErrorActionPreference = 'Stop'
    $origin = $env:AIGO_API_URL
    if ($origin -notmatch '\Ahttps://[^/\\@?#\s]+\z' -or
        ![Uri]::IsWellFormedUriString($origin, 'Absolute')) { throw 'Invalid AIGO_API_URL' }
    $root = $env:LOCALAPPDATA
    if (!$root -or [IO.Path]::GetFullPath($root) -cne $root) { throw 'Expected absolute LOCALAPPDATA' }
    $dir = Join-Path $root 'Programs\aigo-v2'
    $target = Join-Path $dir 'aigo.exe'
    $staged = Join-Path $dir ".aigo-$([Guid]::NewGuid()).exe"
    $request = @{ UseBasicParsing = $true; MaximumRedirection = 0; TimeoutSec = 60 }
    function Get-ReleaseText($url) {
        $response = Invoke-WebRequest $url @request
        if ($response.StatusCode -ne 200) { throw "Expected HTTP 200: $url" }
        if ($response.Content -is [byte[]]) { return [Text.Encoding]::ASCII.GetString($response.Content) }
        return $response.Content
    }
    $protocol = [Net.ServicePointManager]::SecurityProtocol
    try {
        if ($PSVersionTable.PSEdition -eq 'Desktop') {
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        }
        $latest = Get-ReleaseText "$origin/cli/latest"
        if ($latest -cnotmatch '\A([0-9]+\.[0-9]+\.[0-9]+)(\r?\n)?\z') { throw 'Expected X.Y.Z' }
        $version = $Matches[1]
        $base = "https://urfit-aigo-downloads.s3.ap-northeast-1.amazonaws.com/v$version"
        $asset = "aigo-v$version-windows-amd64.exe"
        $sums = Get-ReleaseText "$base/SHA256SUMS"
        $expected = $null
        foreach ($line in $sums -split '\r?\n') {
            if (!$line) { continue }
            if ($line -cnotmatch '\A([0-9a-fA-F]{64})[ \t]+\*?(\S+)\z') { throw 'Malformed SHA256SUMS' }
            if (!$Matches[2].Equals($asset)) { continue }
            if ($expected) { throw "Duplicate checksum for $asset" }
            $expected = $Matches[1]
        }
        if (!$expected) { throw "Missing checksum for $asset" }

        [void][IO.Directory]::CreateDirectory($dir)
        if ([IO.Directory]::GetFileSystemEntries($dir).Length) { throw "Directory not empty: $dir" }
        Invoke-WebRequest "$base/$asset" @request -OutFile $staged
        $hash = Get-FileHash -LiteralPath $staged -Algorithm SHA256
        if ($hash.Hash -ne $expected) { throw "Checksum mismatch for $asset" }

        $start = [Diagnostics.ProcessStartInfo]::new($staged, '--version')
        $start.UseShellExecute = $false
        $start.WorkingDirectory = $dir
        $start.RedirectStandardOutput = $true
        $start.EnvironmentVariables.Clear()
        foreach ($key in 'SystemRoot', 'WINDIR', 'TEMP', 'TMP') {
            $start.EnvironmentVariables[$key] = [Environment]::GetEnvironmentVariable($key)
        }
        $probe = [Diagnostics.Process]::Start($start)
        try {
            if (!$probe.WaitForExit(30000)) {
                $probe.Kill()
                [void]$probe.WaitForExit(5000)
                throw 'CLI version check timed out'
            }
            if ($probe.ExitCode -ne 0 -or
                $probe.StandardOutput.ReadToEnd() -cnotmatch "\Aaigo $([regex]::Escape($version))(\r?\n)?\z") {
                throw "Expected aigo $version"
            }
        } finally { $probe.Dispose() }
        [IO.File]::Move($staged, $target)
        $target
    } finally {
        [Net.ServicePointManager]::SecurityProtocol = $protocol
        if ([IO.File]::Exists($staged)) { [IO.File]::Delete($staged) }
    }
}
```

## 選用租戶腳本

僅限現行原則允許執行腳本時使用。先下載並檢閱，確認來源、校驗與版號檢查都與上方一致。

```powershell
$cli = $installer = $null
$installer = & {
    $ErrorActionPreference = 'Stop'
    $origin = $env:AIGO_API_URL
    if ($origin -notmatch '\Ahttps://[^/\\@?#\s]+\z' -or
        ![Uri]::IsWellFormedUriString($origin, 'Absolute')) { throw 'Invalid AIGO_API_URL' }
    if ($env:AIGO_VERSION -or $env:AIGO_DOWNLOAD_URL) { throw 'Check release overrides' }
    $root = $env:LOCALAPPDATA
    if (!$root -or [IO.Path]::GetFullPath($root) -cne $root) { throw 'Expected absolute LOCALAPPDATA' }
    $file = Join-Path $root "aigo-$([Guid]::NewGuid()).ps1"
    $protocol = [Net.ServicePointManager]::SecurityProtocol
    try {
        if ($PSVersionTable.PSEdition -eq 'Desktop') {
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        }
        Invoke-WebRequest "$origin/install.ps1" -UseBasicParsing -MaximumRedirection 0 -TimeoutSec 60 -OutFile $file
        $content = Get-Content -LiteralPath $file -Raw
        if (!$content -or $content -match '^\s*<') { throw 'Unexpected installer' }
        $content | Out-Host
        $file
    } catch { [IO.File]::Delete($file); throw }
    finally { [Net.ServicePointManager]::SecurityProtocol = $protocol }
}
```

檢閱通過並取得同意後，擇一執行。兩者都明確指定目錄，忽略舊的 `AIGO_INSTALL_DIR`。

- 保留舊版、不改 PATH 時，先設 `$dir = "$env:LOCALAPPDATA\Programs\aigo-v2"`，確認目錄為空或尚未建立，再執行 `& $installer -ApiUrl $env:AIGO_API_URL -InstallDir $dir -NoModifyPath`。
- 允許替換預設位置的 CLI 並加入使用者 PATH 時，執行 `& $installer -ApiUrl $env:AIGO_API_URL -InstallDir "$env:LOCALAPPDATA\Programs\aigo"`。若 `AIGO_NO_MODIFY_PATH=1`，PATH 不變。

即使失敗或取消，也用 `Remove-Item -LiteralPath $installer` 清理下載的腳本。成功後將 `$cli` 設為安裝器顯示的 `aigo.exe` 完整路徑。

## 驗證

安裝成功後，在同一個視窗核對版號，技能清單應只有 `aigo`。

```powershell
& {
    if (!$cli) { throw 'Installation incomplete' }
    & $cli --version
    if ($LASTEXITCODE -ne 0) { throw 'Version check failed' }
    & $cli skills list --json
}
```

遇到網頁、重新導向、403、404 或校驗失敗就停下，回報錯誤並請部署管理員確認下載位置。不要改用其他來源或放寬執行原則。

後續沿用完整路徑，例如 `& $cli auth whoami`。確認要更新這支 v2 才執行 `& $cli update`。若提示舊檔仍在使用，等程式結束後只清理提示列出的 `.exe.old`。
