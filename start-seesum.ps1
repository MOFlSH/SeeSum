$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
node .\scripts\start-server.cjs
