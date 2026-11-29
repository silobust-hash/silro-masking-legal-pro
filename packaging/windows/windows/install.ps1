param([switch]$NoLaunch)
$ErrorActionPreference = 'Stop'
try {
  if ($PSVersionTable.PSVersion.Major -lt 5) { throw 'Windows PowerShell 5.1 or later is required.' }
  if (-not [Environment]::Is64BitOperatingSystem) { throw '64-bit Windows is required.' }
  $SourceRoot = Split-Path -Parent $PSScriptRoot
  $AppHome = Join-Path $env:LOCALAPPDATA 'SilroMaskingLegalPro\v{{VERSION}}-windows-x64'
  Write-Host '실로마스킹 Legal Pro v{{VERSION}} - Windows x64 설치'
  Write-Host '최초 설치에는 npm 라이브러리를 받기 위한 인터넷 연결이 필요합니다.'
  Write-Host '문서 마스킹은 내 컴퓨터에서 처리합니다. 별도 Node.js 설치나 관리자 권한은 필요하지 않습니다.'
  Write-Host '[1/6] 배포 파일 무결성 확인'
  $Manifest = Get-Content -LiteralPath (Join-Path $SourceRoot 'windows\package-manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $SourcePrefix = [IO.Path]::GetFullPath($SourceRoot).TrimEnd('\') + '\'
  foreach ($Item in $Manifest.files) {
    $File = [IO.Path]::GetFullPath((Join-Path $SourceRoot ($Item.path.Replace('/', '\'))))
    if (-not $File.StartsWith($SourcePrefix, [StringComparison]::OrdinalIgnoreCase)) { throw 'Invalid manifest path.' }
    if ((Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash.ToLowerInvariant() -ne $Item.sha256) {
      throw ('파일 검증 실패: ' + $Item.path)
    }
  }
  Write-Host '[2/6] 사용자 전용 폴더에 설치'
  New-Item -ItemType Directory -Path $AppHome -Force | Out-Null
  Copy-Item -LiteralPath (Join-Path $SourceRoot 'openredaction-main') -Destination $AppHome -Recurse -Force
  Copy-Item -LiteralPath (Join-Path $SourceRoot 'windows') -Destination $AppHome -Recurse -Force
  Copy-Item -LiteralPath (Join-Path $SourceRoot 'start-windows.bat') -Destination $AppHome -Force
  Copy-Item -LiteralPath (Join-Path $SourceRoot 'README-WINDOWS.txt') -Destination $AppHome -Force
  Write-Host '[3/6] 포함된 공식 Node.js 실행 환경 설치'
  $RuntimeZip = Join-Path $SourceRoot 'runtime\node-v22.23.4-win-x64.zip'
  if ((Get-FileHash -LiteralPath $RuntimeZip -Algorithm SHA256).Hash.ToLowerInvariant() -ne 'cbc74b5e0982c9dbb41525fd8fb5dcd32fbee237863f7829072f4639a1ce5f20') {
    throw 'Node.js runtime checksum mismatch.'
  }
  $RuntimeHome = Join-Path $AppHome 'runtime'
  New-Item -ItemType Directory -Path $RuntimeHome -Force | Out-Null
  Expand-Archive -LiteralPath $RuntimeZip -DestinationPath $RuntimeHome -Force
  $NodeHome = Join-Path $RuntimeHome 'node-v22.23.4-win-x64'
  $Node = Join-Path $NodeHome 'node.exe'
  $Npm = Join-Path $NodeHome 'npm.cmd'
  if (-not (Test-Path -LiteralPath $Node)) { throw 'Bundled node.exe was not found.' }
  $env:PATH = $NodeHome + ';' + $env:PATH
  $env:NEXT_TELEMETRY_DISABLED = '1'
  Write-Host '[4/6] 잠금 파일 기준 라이브러리 설치 (수 분 소요)' 
  Push-Location (Join-Path $AppHome 'openredaction-main')
  try {
    & $Npm ci --workspaces --include-workspace-root --include=dev --include=optional --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed. Check your internet connection and retry installation.' }
    if (-not (Test-Path -LiteralPath (Join-Path $AppHome 'openredaction-main\packages\core\dist\index.js'))) { throw 'Prebuilt masking engine was not found.' }
  } finally { Pop-Location }
  Write-Host '[5/6] 화면 프로그램 만들기 (1~3분)'
  $SiteHome = Join-Path $AppHome 'openredaction-main\site'
  $NextBin = Join-Path $AppHome 'openredaction-main\node_modules\next\dist\bin\next'
  $BuildDir = Join-Path $SiteHome '.next'
  if (Test-Path -LiteralPath $BuildDir) { Remove-Item -LiteralPath $BuildDir -Recurse -Force -ErrorAction SilentlyContinue }
  Push-Location $SiteHome
  try {
    & $Node $NextBin build
    if ($LASTEXITCODE -ne 0) {
      Write-Host '  (참고) 화면 프로그램을 미리 만들지 못했습니다. 실행할 때 개발 방식으로 대신 엽니다. 조금 느릴 수 있습니다.' -ForegroundColor Yellow
      if (Test-Path -LiteralPath $BuildDir) { Remove-Item -LiteralPath $BuildDir -Recurse -Force -ErrorAction SilentlyContinue }
    }
  } finally { Pop-Location }
  Write-Host '[6/6] 바탕화면 바로가기 만들기'
  $Shell = New-Object -ComObject WScript.Shell
  $Link = $Shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) '실로마스킹 Legal Pro.lnk'))
  $Link.TargetPath = Join-Path $AppHome 'start-windows.bat'
  $Link.WorkingDirectory = $AppHome
  $Link.Description = '실로마스킹 Legal Pro - 내 컴퓨터에서 개인정보 마스킹'
  $Link.Save()
  Write-Host ('설치 완료: ' + $AppHome)
  if (-not $NoLaunch) { & (Join-Path $AppHome 'windows\start.ps1') }
} catch {
  Write-Host ('[오류] ' + $_.Exception.Message) -ForegroundColor Red
  exit 1
}
