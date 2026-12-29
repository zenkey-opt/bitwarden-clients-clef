param(
  [string]$Repo = "zenkey-opt/bitwarden-clients-clef",
  [string]$InstallDir = "$HOME\BitwardenClefExtension"
)

$ErrorActionPreference = "Stop"

Write-Host "Checking latest release from https://github.com/$Repo ..."
$release = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -Headers @{
  "Accept" = "application/vnd.github+json"
  "User-Agent" = "bitwarden-clef-updater"
}

$asset = $release.assets | Where-Object { $_.name -like "bitwarden-clef-chrome-mv3-*.zip" -and $_.name -notlike "*.sha256" } | Select-Object -First 1
if (-not $asset) {
  throw "No Chrome MV3 zip asset found in release $($release.tag_name)."
}

$versionFile = Join-Path $InstallDir ".clef-installed-release"
if ((Test-Path $versionFile) -and ((Get-Content $versionFile -Raw).Trim() -eq $release.tag_name)) {
  Write-Host "Already up to date ($($release.tag_name)) at $InstallDir"
  exit 0
}

$tmpZip = Join-Path ([System.IO.Path]::GetTempPath()) $asset.name
$tmpExtract = Join-Path ([System.IO.Path]::GetTempPath()) ("bw-clef-" + [Guid]::NewGuid().ToString("N"))

Write-Host "Downloading $($asset.name) ($($release.tag_name)) ..."
Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $tmpZip

Expand-Archive -Path $tmpZip -DestinationPath $tmpExtract -Force
New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null

Get-ChildItem -Path $InstallDir -Force | Where-Object { $_.Name -ne ".clef-installed-release" } | Remove-Item -Recurse -Force
Get-ChildItem -Path $tmpExtract -Force | Move-Item -Destination $InstallDir -Force

Set-Content -Path $versionFile -Value $release.tag_name -Encoding UTF8
Remove-Item -Path $tmpZip -Force -ErrorAction SilentlyContinue
Remove-Item -Path $tmpExtract -Recurse -Force -ErrorAction SilentlyContinue

Write-Host "Updated unpacked extension to $($release.tag_name) at: $InstallDir"
Write-Host "Open chrome://extensions and click Reload on Bitwarden."
