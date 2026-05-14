# One-time setup: Link projects to your Expo account
# Run this in your terminal (interactive - you'll need to press Enter when prompted)
# Run: .\init-eas.ps1

Write-Host "Configuring Farm Supervisor..." -ForegroundColor Cyan
Set-Location "$PSScriptRoot\Farm-supervisor"
npx eas init

Write-Host "`nConfiguring Farm Worker..." -ForegroundColor Cyan
Set-Location "$PSScriptRoot\worker"
npx eas init

Write-Host "`nDone! Now run .\build-apks.ps1 to build." -ForegroundColor Green
