$ErrorActionPreference = 'Stop'
$BrowserJob = $null
try {
  $AppHome = Split-Path -Parent $PSScriptRoot
  $NodeHome = Join-Path $AppHome 'runtime\node-v22.23.4-win-x64'
  $Node = Join-Path $NodeHome 'node.exe'
  $Project = Join-Path $AppHome 'openredaction-main'
  $Next = Join-Path $Project 'node_modules\next\dist\bin\next'
  $Core = Join-Path $Project 'packages\core\dist\index.js'
  if (-not (Test-Path -LiteralPath $Node) -or -not (Test-Path -LiteralPath $Next) -or -not (Test-Path -LiteralPath $Core)) {
    throw '설치가 완료되지 않았습니다. 압축을 푼 폴더의 install-windows.bat를 먼저 실행해 주세요.'
  }
  $env:PATH = $NodeHome + ';' + $env:PATH
  $env:NEXT_TELEMETRY_DISABLED = '1'
  $Url = 'http://127.0.0.1:3939/legal-pro'
  $Client = New-Object Net.Sockets.TcpClient
  try { $Client.Connect('127.0.0.1', 3939); $PortBusy = $true } catch { $PortBusy = $false } finally { $Client.Close() }
  if ($PortBusy) {
    try { $Existing = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 20 } catch { throw '3939 포트를 다른 프로그램이 사용하고 있습니다.' }
    if ($Existing.Content -notmatch '실로마스킹 Legal Pro') { throw '3939 포트를 다른 프로그램이 사용하고 있습니다.' }
    Start-Process $Url
    return
  }
  Write-Host '실로마스킹 Legal Pro - Windows x64'
  Write-Host ('주소: ' + $Url)
  Write-Host '준비되면 브라우저가 열립니다. 이 창을 유지해 주세요. 종료하려면 Ctrl+C를 누르세요.'
  $BrowserJob = Start-Job -ArgumentList $Url -ScriptBlock {
    param($Address)
    for ($i = 0; $i -lt 120; $i++) {
      try {
        $Page = Invoke-WebRequest -Uri $Address -UseBasicParsing -TimeoutSec 3
        if ($Page.StatusCode -eq 200 -and $Page.Content -match '실로마스킹 Legal Pro') { Start-Process $Address; return }
      } catch { }
      Start-Sleep -Seconds 2
    }
  }
  Push-Location (Join-Path $Project 'site')
  try {
    # 설치할 때 만들어 둔 화면 프로그램이 있으면 그것으로 띄우고, 없으면 개발 방식으로 띄운다. 어느 쪽이든 이 컴퓨터(127.0.0.1)에서만 연다.
    if (Test-Path -LiteralPath (Join-Path $Project 'site\.next\BUILD_ID')) {
      & $Node $Next start --hostname 127.0.0.1 --port 3939
    } else {
      & $Node $Next dev --hostname 127.0.0.1 --port 3939
    }
    if ($LASTEXITCODE -ne 0) { throw 'Local server stopped with an error.' }
  } finally { Pop-Location }
} catch {
  Write-Host ('[오류] ' + $_.Exception.Message) -ForegroundColor Red
  exit 1
} finally {
  if ($null -ne $BrowserJob) { Remove-Job -Job $BrowserJob -Force -ErrorAction SilentlyContinue }
}
