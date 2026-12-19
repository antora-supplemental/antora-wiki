param(
  [string]$Tag = "antora-supplemental/mediawiki-sticky:1.43"
)
$ErrorActionPreference = "Stop"
$dir = Split-Path -Parent $PSScriptRoot
docker build -t $Tag -f "$PSScriptRoot\Dockerfile" $dir
Write-Host "Built custom patched MediaWiki image: $Tag"
