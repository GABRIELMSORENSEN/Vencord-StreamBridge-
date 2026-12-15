# Windows PowerShell 5.1 / PowerShell 7
param([switch]$Verificar)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if ($env:OS -ne 'Windows_NT') { throw 'Use o PowerShell no Windows.' }
$base = Join-Path $env:APPDATA Vencord
$dist = Join-Path $base dist
$root = Join-Path $env:LOCALAPPDATA Discord
$temp = Join-Path ([IO.Path]::GetTempPath()) ("StreamBridge-" + [guid]::NewGuid())
$cli = Join-Path $temp VencordInstallerCli.exe
$zip = Join-Path $temp build.zip
$settings = Join-Path $base 'settings\settings.json'
function Get-CheckedFile($url, $path, $hash) {
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $path
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $hash) {
        throw "SHA-256 incorreto em $path. Download rejeitado."
    }
}
function Find-DiscordStable {
    Get-ChildItem "$root\app-*\Discord.exe" -File -ErrorAction SilentlyContinue |
        Sort-Object { [version]($_.Directory.Name.Substring(4)) } -Descending |
        Select-Object -First 1
}
function Test-Loader {
    if (!(Test-Path -LiteralPath $asar) -or (Get-Item -LiteralPath $asar).Length -gt 8192) { return $false }
    $target = (Join-Path $dist 'patcher.js').Replace('\','\\')
    return [IO.File]::ReadAllText($asar).Contains($target) -and (Test-Path -LiteralPath $original)
}
function Enable-Bridge {
    if (!(Test-Path -LiteralPath $settings)) { return }
    $json = [IO.File]::ReadAllText($settings)
    $options = ($json | ConvertFrom-Json).plugins.StreamBridge
    if ($null -eq $options -or ($options.enabled -ne $false -and $options.direct -ne $false)) { return }
    # Preserve the rest of the user's JSON byte for byte.
    $match = [regex]::Match($json, '"StreamBridge"\s*:\s*\{[^{}]*\}')
    if (!$match.Success) { throw 'Configuracao StreamBridge inesperada.' }
    $updated = $match.Value -replace '("(?:enabled|direct)"\s*:\s*)false','$1true'
    $newJson = $json.Remove($match.Index,$match.Length).Insert($match.Index,$updated)
    $check = ($newJson | ConvertFrom-Json).plugins.StreamBridge
    if ($check.enabled -eq $false -or $check.direct -eq $false) { throw 'Falha ao ativar StreamBridge.' }
    [IO.File]::WriteAllText($settings,$newJson,[Text.UTF8Encoding]::new($false))
}
New-Item -ItemType Directory -Path $temp | Out-Null
try {
    Write-Host 'Baixando Vencord com StreamBridge 0.4.0 e instalador oficial...'
    Get-CheckedFile 'https://github.com/GABRIELMSORENSEN/Vencord-StreamBridge-/releases/download/v0.4.0/StreamBridge-0.4.0.zip' $zip '7600e70de1b52dc781a5601b6ccd93a83daea4ed8d8a9b34eb7f21d5fd42c501'
    Get-CheckedFile 'https://github.com/Vencord/Installer/releases/download/v1.5.3/VencordInstallerCli.exe' $cli '5f980c10aaee7983843dbdc540c2d2a45bb6a266f9683635ce538bc9a9190643'
    Expand-Archive -LiteralPath $zip -DestinationPath "$temp\build"
    $src = "$temp\build\dist"
    foreach ($file in 'renderer.js','patcher.js','preload.js','renderer.css','package.json') {
        if (!(Test-Path "$src\$file" -PathType Leaf)) { throw "Pacote incompleto. Falta $file" }
    }
    if (![IO.File]::ReadAllText("$src\renderer.js").Contains('StreamBridge')) { throw 'Plugin ausente.' }
    $version = [Diagnostics.ProcessStartInfo]::new($cli,'--version')
    $version.UseShellExecute = $false
    $version.EnvironmentVariables['VENCORD_USER_DATA_DIR'] = $temp
    $probe = [Diagnostics.Process]::Start($version)
    $probe.WaitForExit()
    if ($probe.ExitCode -ne 0) { throw 'Instalador oficial indisponivel.' }
    $exe = Find-DiscordStable
    if ($Verificar) {
        Write-Host "Pacote e instalador verificados. Discord Stable encontrado = $([bool]$exe)"
        return
    }
    if (!$exe) {
        if (!(Get-Command winget.exe -ErrorAction SilentlyContinue)) { throw 'Instale Discord Desktop pelo site discord.com e repita o comando.' }
        & winget.exe install --id Discord.Discord --exact --silent --source winget
        $exe = Find-DiscordStable
        if (!$exe) { throw 'Discord Stable nao encontrado apos winget.' }
    }
    $resources = Join-Path $exe.DirectoryName resources
    $asar = Join-Path $resources app.asar
    $original = Join-Path $resources _app.asar
    $ready = Test-Loader
    $backup = Join-Path $env:LOCALAPPDATA ("StreamBridge\backups\" + (Get-Date -Format yyyyMMdd-HHmmss-fff))
    New-Item -ItemType Directory -Path $backup -Force | Out-Null
    if (Test-Path -LiteralPath $dist) { Copy-Item -LiteralPath $dist -Destination "$backup\dist" -Recurse }
    if (Test-Path -LiteralPath $settings) { Copy-Item -LiteralPath $settings -Destination $backup }
    foreach ($item in $asar,$original) {
        if (Test-Path -LiteralPath $item) { Copy-Item -LiteralPath $item -Destination $backup }
    }
    Write-Host "Backup em $backup"
    Get-Process -Name Discord -ErrorAction SilentlyContinue |
        Where-Object { $_.Path -like "$root\app-*\Discord.exe" } | Stop-Process -Force
    Start-Sleep -Seconds 1
    try {
        New-Item -ItemType Directory -Path $dist -Force | Out-Null
        Copy-Item "$src\*" -Destination $dist -Force
        Enable-Bridge
        if (!$ready) {
            $proc = [Diagnostics.ProcessStartInfo]::new($cli,'--install --branch stable')
            $proc.UseShellExecute = $false
            $proc.EnvironmentVariables['VENCORD_DEV_INSTALL'] = '1'
            $proc.EnvironmentVariables['VENCORD_USER_DATA_DIR'] = $base
            $child = [Diagnostics.Process]::Start($proc)
            $child.WaitForExit()
            if ($child.ExitCode -ne 0) { throw 'Falha no instalador oficial.' }
        }
        if (!(Test-Loader)) { throw 'Discord nao carregou o caminho esperado do Vencord.' }
        foreach ($file in Get-ChildItem $src -File) {
            if ((Get-FileHash $file.FullName).Hash -ne (Get-FileHash "$dist\$($file.Name)").Hash) { throw 'Falha na copia.' }
        }
    } catch {
        if (Test-Path "$backup\dist") { Copy-Item "$backup\dist\*" -Destination $dist -Recurse -Force }
        if (Test-Path "$backup\settings.json") { Copy-Item "$backup\settings.json" -Destination $settings -Force }
        foreach ($name in 'app.asar','_app.asar') {
            if (Test-Path "$backup\$name") { Copy-Item "$backup\$name" -Destination $resources -Force }
        }
        if (!(Test-Path "$backup\_app.asar") -and (Test-Path "$backup\app.asar") -and (Test-Path $original)) {
            if ((Get-FileHash $original).Hash -eq (Get-FileHash "$backup\app.asar").Hash) {
                Remove-Item -LiteralPath $original
            }
        }
        throw
    }
    Start-Process -FilePath $exe.FullName
    Write-Host 'StreamBridge instalado. Entre na chamada e clique no monitor azul ao lado da camera.'
} finally {
    if ((Split-Path $temp -Leaf) -match '^StreamBridge-[0-9a-f-]{36}$') {
        Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
    }
}

