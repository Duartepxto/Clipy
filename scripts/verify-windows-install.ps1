param([Parameter(Mandatory)][ValidateSet('clean','upgrade')][string]$Scenario)
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted') { throw 'Run in a disposable GitHub-hosted Windows runner.' }
$env:CLIPY_HOME = Join-Path $env:RUNNER_TEMP 'qa-profile'
$env:CLIPY_WORKSPACE = Join-Path $env:RUNNER_TEMP 'qa-workspace'
$env:CLIPY_PORT = '18877'
$destination = Join-Path $env:RUNNER_TEMP 'qa-install'
$exe = Join-Path $destination 'Clipy.exe'
$api = "http://127.0.0.1:$env:CLIPY_PORT/api"

function Install-Setup([string]$path) {
    $result = Start-Process -FilePath $path -ArgumentList "/S /currentuser /D=$destination" -Wait -PassThru
    if ($result.ExitCode -ne 0) { throw "Installer exited with $($result.ExitCode)" }
}
function Start-Installed([string]$version) {
    $shell = New-Object -ComObject WScript.Shell
    $desktop = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Clipy.lnk'
    $menu = Get-ChildItem ([Environment]::GetFolderPath('Programs')) -Filter Clipy.lnk -Recurse
    if (@($menu).Count -ne 1) { throw 'Expected one Start menu shortcut' }
    foreach ($link in $desktop,$menu.FullName) {
        if (!(Test-Path -LiteralPath $link) -or $shell.CreateShortcut($link).TargetPath -ne $exe) { throw "Unexpected shortcut: $link" }
    }
    if ((Get-Item $exe).VersionInfo.ProductVersion -notlike "$version*") { throw "Wrong binary: $exe" }
    Start-Process -FilePath $desktop
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        try { $state = Invoke-RestMethod "$api/snapshot" -TimeoutSec 5 } catch { Start-Sleep 1; continue }
        if ($state.host.version -ne $version) { throw "Running $($state.host.version), expected $version" }
        return $state
    }
    throw 'Clipy failed to start from the desktop shortcut'
}
if ($Scenario -eq 'upgrade') {
    $old = @(Get-ChildItem old-release -Filter '*.exe')
    if ($old.Count -ne 1) { throw 'Expected one baseline installer' }
    Install-Setup $old[0].FullName
    $baseline = Start-Installed '0.6.0'
    if ($baseline.profile.onboarded) { throw 'Unexpected existing profile' }
    Invoke-RestMethod "$api/onboard" -Method Post -Headers @{'x-clipy'='1'} -ContentType 'application/json' -Body '{"name":"Upgrade fixture","engine":"claude","template":"starter"}' | Out-Null
    $before = Invoke-RestMethod "$api/snapshot"
    if (!$before.agents.Count) { throw 'Baseline profile has no agents' }
    Get-Process Clipy | Where-Object Path -eq $exe | Stop-Process -Force
}
$candidate = @(Get-ChildItem release -Filter 'Clipy-Setup-*.exe')
if ($candidate.Count -ne 1) { throw 'Expected one candidate installer' }
$version = (Get-Content desktop/package.json -Raw | ConvertFrom-Json).version
Install-Setup $candidate[0].FullName
$after = Start-Installed $version
if ($Scenario -eq 'clean') {
    if ($after.profile.onboarded) { throw 'New profile skipped onboarding' }
} else {
    if (!$after.profile.onboarded -or $after.profile.name -ne $before.profile.name -or
        (Compare-Object @($before.agents.id) @($after.agents.id))) { throw 'Upgrade changed the profile or agents' }
}
Write-Host "$Scenario verified for Clipy $version"
