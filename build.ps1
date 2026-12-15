param([Parameter(Mandatory)][string]$Vencord)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $Vencord).Path
if (!(Test-Path -LiteralPath (Join-Path $root 'src/main/ipcPlugins.ts'))) { throw 'Vencord checkout required' }
$target = Join-Path $root 'src/userplugins/streamBridge'
if (Test-Path -LiteralPath $target) {
    Copy-Item -LiteralPath $target -Destination (Join-Path $root ('streamBridge-backup-' + (Get-Date -Format yyyyMMddHHmmss))) -Recurse
}
New-Item -ItemType Directory -Path $target -Force | Out-Null
Copy-Item -Path (Join-Path $PSScriptRoot 'src/userplugins/streamBridge/*') -Destination $target -Force
Push-Location $root
try {
    foreach ($task in @('install --frozen-lockfile','test:ts','build --dev')) {
        $params = $task.Split(' ')
        $version = (Get-Content package.json -Raw | ConvertFrom-Json).packageManager.Split('@')[1]
        $localCli = Join-Path $env:LOCALAPPDATA "pnpm\.tools\pnpm\$version\node_modules\pnpm\bin\pnpm.mjs"
        if (Test-Path -LiteralPath $localCli) { node $localCli @params }
        else { pnpm @params }
        if ($LASTEXITCODE) { throw $task }
    }
} finally { Pop-Location }
