param(
    [switch]$Codex,
    [switch]$Claude,
    [switch]$OpenCode
)
$ErrorActionPreference = 'Stop'

function Find-Npm {
    $command = Get-Command npm.cmd -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($command) { return $command.Source }
    $locations = @(
        (Join-Path $env:ProgramFiles 'nodejs\npm.cmd'),
        (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\npm.cmd')
    )
    return $locations | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
}

try {
    $npm = Find-Npm
    if (!$npm) {
        $winget = Get-Command winget.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if (!$winget) { throw 'Install Node.js LTS from nodejs.org, then run Clipy Setup again to add the engines.' }
        Write-Output 'Installing Node.js LTS with Windows Package Manager...'
        & $winget.Source install --id OpenJS.NodeJS.LTS --exact --source winget --silent --accept-package-agreements --accept-source-agreements --disable-interactivity
        $npm = Find-Npm
        if (!$npm) { throw 'Node.js installation did not finish. Install Node.js LTS and run Clipy Setup again to add the engines.' }
    }

    # npm.cmd launches node.exe from its own directory. Existing custom prefixes
    # remain in effect so Setup and a later terminal use the same engine versions.
    $env:Path = (Split-Path -Parent $npm) + ';' + $env:Path
    $engines = @()
    if ($Codex) { $engines += '@openai/codex' }
    if ($Claude) { $engines += '@anthropic-ai/claude-code' }
    if ($OpenCode) { $engines += 'opencode-ai' }
    $failed = @()
    foreach ($engine in $engines) {
        Write-Output "Installing $engine..."
        & $npm install --global --no-fund --no-audit --registry 'https://registry.npmjs.org/' $engine
        if ($LASTEXITCODE -ne 0) { $failed += $engine }
    }
    if ($failed.Count) { throw "Could not install $($failed -join ', '). See the installation details." }
    exit 0
} catch {
    Write-Output $_.Exception.Message
    exit 1
}
