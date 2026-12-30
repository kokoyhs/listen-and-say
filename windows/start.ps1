# Listen & Say를 켠다. start.bat이 부른다.
param([switch]$Yes, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Set-Location (Split-Path $PSScriptRoot -Parent)
$url = 'http://localhost:5176'

function Stop-With($text) {
  Write-Host ''
  Write-Host $text -ForegroundColor Yellow
  exit 1
}
function Update-Path {
  $env:Path = @([Environment]::GetEnvironmentVariable('Path', 'Machine'), [Environment]::GetEnvironmentVariable('Path', 'User'), $env:Path) -join ';'
}
function Test-Node {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { return $false }
  $v = [version]((node -v).TrimStart('v'))
  return ($v -ge [version]'22.12.0') -or ($v.Major -eq 20 -and $v -ge [version]'20.19.0')
}
function Install-Tool($name, $id, $page) {
  Write-Host ''
  Write-Host "$name 프로그램이 필요해요."
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { Stop-With "$page 에서 $name 을(를) 설치한 뒤 다시 켜 주세요." }
  if (-not $Yes) {
    $answer = Read-Host '지금 설치할까요? (Y/N)'
    if ($answer -notmatch '^[yY]') { Stop-With "$name 을(를) 설치해야 켤 수 있어요." }
  }
  winget install --id $id -e --source winget --accept-package-agreements --accept-source-agreements
  Update-Path
}
function Test-Site {
  try { return (Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 2).Content -match 'Listen &amp; Say' } catch { return $false }
}
function Open-Site {
  if ($NoBrowser) { return }
  # 자동 번역이 Chrome에서만 되므로 Chrome이 있으면 Chrome으로 연다
  try { Start-Process chrome $url } catch { Start-Process $url }
}

if (Test-Site) {
  Write-Host '이미 켜져 있어요. 브라우저를 열게요.'
  Open-Site
  exit 0
}

Update-Path
if (-not (Test-Node)) {
  Install-Tool 'Node.js' 'OpenJS.NodeJS.LTS' 'https://nodejs.org'
  if (-not (Test-Node)) { Stop-With 'Node.js를 찾지 못했어요. 이 창을 닫고 start.bat을 다시 켜 주세요.' }
}
if (-not (Get-Command uvx -ErrorAction SilentlyContinue)) {
  Install-Tool 'uv (자막을 가져올 때 씀)' 'astral-sh.uv' 'https://docs.astral.sh/uv'
  if (-not (Get-Command uvx -ErrorAction SilentlyContinue)) { Stop-With 'uv를 찾지 못했어요. 이 창을 닫고 start.bat을 다시 켜 주세요.' }
}

# 처음이거나 새 버전을 받았으면 필요한 파일을 받는다
$stamp = 'node_modules\.installed'
$lock = (Get-FileHash package-lock.json).Hash
if (-not (Test-Path $stamp) -or (Get-Content $stamp) -ne $lock) {
  Write-Host ''
  Write-Host '필요한 파일을 받는 중이에요. 처음에는 몇 분 걸릴 수 있어요.'
  & npm.cmd ci --no-fund --no-audit
  if ($LASTEXITCODE -ne 0) { Stop-With '파일을 받지 못했어요. 인터넷 연결을 확인하고 다시 켜 주세요.' }
  Set-Content $stamp $lock
}

$server = Start-Process npm.cmd -ArgumentList 'run', 'dev', '--', '--port', '5176', '--strictPort' -NoNewWindow -PassThru
for ($i = 0; $i -lt 60 -and -not (Test-Site); $i++) {
  if ($server.HasExited) { Stop-With '사이트를 켜지 못했어요. 위에 나온 글을 사진으로 찍어 보내 주세요.' }
  Start-Sleep -Milliseconds 500
}
if (-not (Test-Site)) { Stop-With "사이트가 아직 안 열려요. 잠시 뒤 $url 을 직접 열어 보세요." }
Open-Site
Write-Host ''
Write-Host "켜졌어요: $url" -ForegroundColor Green
Write-Host '쓰는 동안 이 창을 닫지 마세요. 끄려면 이 창을 닫으면 돼요.'
$server.WaitForExit()
