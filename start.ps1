$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$origLocation = Get-Location

Write-Host "Starting RehabAI Flask backend on http://127.0.0.1:5000 ..." -ForegroundColor Cyan
$backend = Start-Process -FilePath "python" -ArgumentList "`"$root\backend\app.py`"" -WorkingDirectory $root -PassThru

Start-Sleep -Seconds 2
Write-Host "Backend started (PID: $($backend.Id)). A separate Python console window shows Flask logs." -ForegroundColor Green
Write-Host "Starting RehabAI Angular frontend on http://localhost:4200 ..." -ForegroundColor Cyan

try {
    Set-Location "$root\frontend"
    npm start
}
finally {
    Set-Location $origLocation
    if ($backend -and -not $backend.HasExited) {
        Write-Host "Stopping Flask backend (PID: $($backend.Id))..." -ForegroundColor Yellow
        Stop-Process -Id $backend.Id -Force -ErrorAction SilentlyContinue
    }
}
