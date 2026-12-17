$ErrorActionPreference = "Stop"

Get-Content (Join-Path $PSScriptRoot ".secrets") | ForEach-Object {
    if ($_ -match "^([^=]+)=(.*)$") {
        [Environment]::SetEnvironmentVariable($matches[1], $matches[2], "Process")
    }
}

$env:NODERED_ADMIN_HASH = '$2b$10$Tgdgy6/fz5l3LLjT21vfl.aq.kcl7KbbXVDlUqz10h2nkz2NY53Tq'

Set-Location $PSScriptRoot
node .\node_modules\node-red\red.js -u $PSScriptRoot -s .\settings.js
