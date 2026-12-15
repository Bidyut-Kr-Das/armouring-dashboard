# Businessflow Dashboard – daily tender sync (npm run sync:tender), for Windows Task Scheduler on the office LAN.
# Same shape as tools\flow-sync-task\run-flow-sync.ps1. Runs the four source steps one by one: a step-run never
# allocates tenders and never recosts, which laser-tender still does until the cut-over (docs/order-chain-merge-base.md).
# After the cut-over run it with -Whole: the whole daily job, allocation and recost included.
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\tender-sync-task\run-tender-sync.ps1 [-Whole]
param([switch]$Whole)

$ErrorActionPreference = "Continue"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$logDir = Join-Path $PSScriptRoot "logs"
New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir "tender-sync.log"

# One run at a time: a run still going when the next one starts is not doubled.
$lock = Join-Path $logDir "running.lock"
if ((Test-Path $lock) -and ((Get-Item $lock).LastWriteTime -gt (Get-Date).AddHours(-3))) {
  Add-Content -Encoding utf8 $log "=== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') SKIP previous run still going"
  exit 0
}
Set-Content -Encoding utf8 $lock "tender"
try {
  Set-Location $repo
  $failed = 0
  # "costing" = the costing sheet refresh (step 1 of laser-tender's nightly costing job): its own job, so it runs both ways.
  # "laser" = what laser-tender's own database holds and we lack (edits on tender rows, costing results, its ERP copy); before
  # "logistics", so our own ERP read wins when it works. Not with -Whole: after the cut-over people edit here.
  $runs = if ($Whole) { @(), @("costing") } else { @("smartsheet"), @("gsheets"), @("supply"), @("laser"), @("logistics"), @("costing") }
  foreach ($stepArgs in $runs) {
    $name = if ($stepArgs.Count) { $stepArgs[0] } else { "whole job" }
    Add-Content -Encoding utf8 $log "=== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') START $name"
    $out = & node scripts/tender-sync.ts @stepArgs 2>&1 | ForEach-Object { "$_" }
    $code = $LASTEXITCODE
    if ($code -ne 0) { $failed++ }
    Add-Content -Encoding utf8 $log $out
    Add-Content -Encoding utf8 $log "=== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') END $name exit=$code"
  }
  exit $failed
} finally {
  Remove-Item $lock -Force -ErrorAction SilentlyContinue
}
