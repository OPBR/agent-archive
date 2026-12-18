# Installs Agent Archive on Windows via winget, Scoop, or the latest official
# GitHub Release. Review before running.
param(
  [switch]$CliOnly
)

$ErrorActionPreference = 'Stop'
$repo = 'OPBR/agent-archive'

function Have($name) {
  return [bool](Get-Command $name -ErrorAction SilentlyContinue)
}

if (-not $CliOnly -and (Have 'winget')) {
  Write-Host 'Installing Agent Archive with winget...'
  winget install --id OPBR.AgentArchive -e --accept-source-agreements --accept-package-agreements
  exit $LASTEXITCODE
}

if (-not $CliOnly -and (Have 'scoop')) {
  Write-Host 'Installing Agent Archive with Scoop...'
  scoop bucket add opbr https://github.com/OPBR/scoop-bucket
  scoop install agent-archive
  exit $LASTEXITCODE
}

$release = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases/latest" -Headers @{ 'User-Agent' = 'agent-archive-skill' }
$tag = $release.tag_name
$version = $tag.TrimStart('v')
$temp = Join-Path $env:TEMP ("agent-archive-" + [guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $temp | Out-Null

$pattern = if ($CliOnly) { 'aa-windows-x64.exe' } else { '_x64-setup.exe' }
$asset = $release.assets | Where-Object { $_.name -like "*$pattern" } | Select-Object -First 1
if (-not $asset) { throw "No release asset matching $pattern for $tag" }
$file = Join-Path $temp $asset.name
Write-Host "Downloading $($asset.browser_download_url)"
Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $file

$sums = $release.assets | Where-Object { $_.name -eq 'SHA256SUMS.txt' } | Select-Object -First 1
if ($sums) {
  $sumFile = Join-Path $temp 'SHA256SUMS.txt'
  Invoke-WebRequest -Uri $sums.browser_download_url -OutFile $sumFile
  $line = Get-Content $sumFile | Where-Object { $_ -match [regex]::Escape($asset.name) + '$' } | Select-Object -First 1
  if ($line) {
    $expected = ($line -split '\s+')[0].ToLowerInvariant()
    $actual = (Get-FileHash -Algorithm SHA256 -Path $file).Hash.ToLowerInvariant()
    if ($expected -ne $actual) { throw "SHA256 mismatch for $($asset.name)" }
  }
}

if ($CliOnly) {
  $binDir = Join-Path $env:LOCALAPPDATA 'agent-archive\bin'
  New-Item -ItemType Directory -Force -Path $binDir | Out-Null
  Copy-Item -Path $file -Destination (Join-Path $binDir 'aa.exe') -Force
  Write-Host "Installed $(Join-Path $binDir 'aa.exe')"
  Write-Host 'Add this directory to PATH if it is not already there.'
  exit 0
}

Write-Host 'Running the unsigned installer. SmartScreen may warn; only continue for the official build.'
Start-Process -FilePath $file -ArgumentList '/S' -Wait
Write-Host 'Agent Archive installed.'
