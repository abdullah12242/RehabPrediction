param(
    [Parameter(Mandatory = $true)]
    [string]$HostIp,

    [Parameter(Mandatory = $true)]
    [string]$KeyPath,

    [string]$User = "ubuntu",
    [string]$Branch = "main"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $KeyPath)) {
    throw "SSH key not found at $KeyPath"
}

$remote = "$User@$HostIp"
$scriptPath = Join-Path $PSScriptRoot "ec2_setup.sh"

Write-Host "Uploading ec2_setup.sh to $remote ..." -ForegroundColor Cyan
scp -i $KeyPath -o StrictHostKeyChecking=accept-new $scriptPath "${remote}:~/ec2_setup.sh"

Write-Host "Executing provisioning & Docker Compose deployment on EC2..." -ForegroundColor Cyan
ssh -i $KeyPath -o StrictHostKeyChecking=accept-new $remote "chmod +x ~/ec2_setup.sh && BRANCH='$Branch' bash ~/ec2_setup.sh"

Write-Host ""
Write-Host "Verifying public internet reachability from local machine..." -ForegroundColor Cyan
$health = Invoke-RestMethod -Uri "http://$HostIp/api/health" -TimeoutSec 15
$health | ConvertTo-Json -Depth 4
Write-Host "Live RehabAI Web App: http://$HostIp/" -ForegroundColor Green
