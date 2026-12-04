<#
.SYNOPSIS
  Stores a random JWT signing key in .NET user-secrets for running the API locally with `dotnet run`.
.DESCRIPTION
  User-secrets live in your user profile, outside the repository, so the key is never committed.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\set-dev-secret.ps1
#>
$ErrorActionPreference = 'Stop'
$project = Join-Path (Split-Path -Parent $PSScriptRoot) 'backend/src/TicketTracker.Api'

$bytes = New-Object byte[] 48
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$key = [Convert]::ToBase64String($bytes)

dotnet user-secrets set "Jwt:SigningKey" $key --project $project | Out-Null
Write-Host "Jwt:SigningKey stored in user-secrets for TicketTracker.Api." -ForegroundColor Green
