# PaKaChi-SM Windows installer (idempotent bootstrap)
[CmdletBinding()]
param(
    [string]$InstallPath = '',
    [ValidateSet('local','api')][string]$Backend = ''
)
$ErrorActionPreference = 'Stop'
function Ask([string]$q) {
    $a = Read-Host ($q + ' [J/n]')
    return [string]::IsNullOrWhiteSpace($a) -or $a -match '^(j|ja|y|yes)$'
}
function Run([string]$exe,[string[]]$args,[string]$cwd='') {
    if ($cwd) { Push-Location $cwd }
    try {
        & $exe @args
        if ($LASTEXITCODE -ne 0) { throw ($exe + ' failed: ' + $LASTEXITCODE) }
    } finally { if ($cwd) { Pop-Location } }
}
function Refresh-Path {
    $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
}
Write-Host 'PaKaChi-SM – lokaler Windows-Installer' -ForegroundColor Green
if (-not $InstallPath) {
    $default = Join-Path $env:LOCALAPPDATA 'PaKaChi-SM'
    $answer = Read-Host ('Installationsort [' + $default + ']')
    $InstallPath = if ($answer) { $answer } else { $default }
}
$InstallPath = [IO.Path]::GetFullPath($InstallPath)
New-Item -ItemType Directory -Force -Path $InstallPath | Out-Null
if (-not (Ask ('PaKaChi unter ' + $InstallPath + ' einrichten bzw. aktualisieren?'))) { exit 0 }

if (-not (Get-Command winget -ErrorAction SilentlyContinue) -and (-not (Get-Command git -ErrorAction SilentlyContinue) -or -not (Get-Command node -ErrorAction SilentlyContinue))) {
    throw 'winget fehlt. Bitte App Installer/Git/Node.js bereitstellen und erneut starten.'
}
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Run winget @('install','--id','Git.Git','-e','--silent','--accept-package-agreements','--accept-source-agreements')
    Refresh-Path
}
$source = Split-Path -Parent $MyInvocation.MyCommand.Path
if ((Test-Path (Join-Path $source 'package.json')) -and ((Resolve-Path $source).Path -eq (Resolve-Path $InstallPath).Path)) {
    $app = $source
} elseif (Test-Path (Join-Path $InstallPath 'package.json')) {
    $app = $InstallPath
    Write-Host 'Bestehende PaKaChi-Installation wird wiederverwendet; lokale Dateien werden nicht durch git pull überschrieben.'
} else {
    if ((Get-ChildItem -Force $InstallPath | Measure-Object).Count) { throw 'Zielordner nicht leer.' }
    Run git @('clone','--branch','develop','--depth','1','https://github.com/Smilez1985/PaKaChi-SM.git',$InstallPath)
    $app = $InstallPath
}
# Probe bootstrap: only Python + the bundled standard-library probe; Node/npm are not required here.
$hardwareDir = Join-Path $app '.pakachi\hardware'
New-Item -ItemType Directory -Force -Path $hardwareDir | Out-Null
$probeScript = Join-Path $app 'scripts\hardware\probe.py'
$pythonCmd = $null; $pythonArgs = @()
if (Get-Command py -ErrorAction SilentlyContinue) { $pythonCmd='py'; $pythonArgs=@('-3') }
elseif (Get-Command python -ErrorAction SilentlyContinue) { $pythonCmd='python' }
if (-not $pythonCmd) {
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { throw 'Python 3 fehlt; winget ist nicht verfügbar.' }
    Run winget @('install','--id','Python.Python.3.12','-e','--silent','--accept-package-agreements','--accept-source-agreements')
    Refresh-Path
    if (Get-Command py -ErrorAction SilentlyContinue) { $pythonCmd='py'; $pythonArgs=@('-3') }
    elseif (Get-Command python -ErrorAction SilentlyContinue) { $pythonCmd='python' }
    else { throw 'Python wurde installiert, ist aber noch nicht im PATH. Installer bitte erneut starten.' }
}
$probeJson = & $pythonCmd @pythonArgs -I $probeScript
if ($LASTEXITCODE -eq 0) {
    try {
        $inventory = $probeJson | ConvertFrom-Json
        $inventoryTemp = Join-Path $hardwareDir 'probe.json.tmp'
        $inventory | ConvertTo-Json -Depth 12 | Set-Content -Encoding UTF8 $inventoryTemp
        Move-Item -Force $inventoryTemp (Join-Path $hardwareDir 'probe.json')
        Write-Host ('Hardware-Inventar erfasst: ' + $inventory.cpu + ' / ' + $inventory.arch) -ForegroundColor Cyan
    } catch { Write-Warning ('Hardware-Inventar konnte nicht gelesen werden: ' + $_.Exception.Message) }
} else { Write-Warning 'Hardware-Probe fehlgeschlagen; Installation wird mit CPU-Fallback fortgesetzt.' }
$nodeOk = $false
if (Get-Command node -ErrorAction SilentlyContinue) {
    $nodeOk = [int]((node -p 'process.versions.node.split(".")[0]').Trim()) -ge 24
}
if (-not $nodeOk) {
    Run winget @('install','--id','OpenJS.NodeJS.24','-e','--silent','--accept-package-agreements','--accept-source-agreements')
    Refresh-Path
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js wurde installiert. Bitte install.ps1 in einem neuen Terminal erneut ausführen.' }
}
$stateScript = Join-Path $app 'scripts\installer-state.mjs'
$stateFile = Join-Path $app '.pakachi\installer-state.json'
Run node @((Join-Path $app 'scripts\hardware\refresh-inventory.mjs'),'--root',$app)
$state = (& node $stateScript --file $stateFile --show) | ConvertFrom-Json
$selected = $Backend
if (-not $selected) {
    $defaultBackend = if ($state.backend) { [string]$state.backend } else { 'local' }
    $answer = Read-Host ('TripoSR-Backend [local/api] [' + $defaultBackend + ']')
    $selected = if ([string]::IsNullOrWhiteSpace($answer)) { $defaultBackend } else { $answer.Trim().ToLowerInvariant() }
}
if ($selected -notin @('local','api')) { throw 'Backend muss local oder api sein.' }
Run node @($stateScript,'--file',$stateFile,'--backend',$selected)

$trip = $null
$externalProvided = $false
if ($selected -eq 'local') {
    $trip = [string]$state.tripoRepo
    if (-not $trip) {
        $external = Read-Host 'Pfad zu einer bereits installierten TripoSR-Quelle (leer = PaKaChi richtet sie lokal ein)'
        if ($external) { $trip = [IO.Path]::GetFullPath($external); $externalProvided = $true }
    }
    if (-not $trip) {
        $trip = Join-Path $app 'tools\TripoSR'
        if (-not (Test-Path (Join-Path $trip 'run.py'))) {
            if (Test-Path $trip) { throw 'TripoSR-Ziel existiert, ist aber kein erkanntes Repository. Dateien werden nicht gelöscht.' }
            New-Item -ItemType Directory -Force -Path (Split-Path $trip -Parent) | Out-Null
            Run git @('clone','--depth','1','https://github.com/VAST-AI-Research/TripoSR.git',$trip)
        }
    }
    if (-not (Test-Path (Join-Path $trip 'run.py')) -or -not (Test-Path (Join-Path $trip 'requirements.txt'))) {
        throw 'Der angegebene TripoSR-Pfad enthält kein vollständiges Upstream-Repository (run.py/requirements.txt).'
    }
    Run node @($stateScript,'--file',$stateFile,'--backend','local','--repo',$trip)
    $pyCmd = $null; $pyArgs = @()
    if (Get-Command py -ErrorAction SilentlyContinue) {
        foreach ($version in @('-3.11','-3.10','-3')) {
            & py $version -c 'import sys;raise SystemExit(sys.version_info < (3,10))' 2>$null
            if ($LASTEXITCODE -eq 0) { $pyCmd = 'py'; $pyArgs = @($version); break }
        }
    }
    if (-not $pyCmd -and (Get-Command python -ErrorAction SilentlyContinue)) {
        & python -c 'import sys;raise SystemExit(sys.version_info < (3,10))' 2>$null
        if ($LASTEXITCODE -eq 0) { $pyCmd = 'python' }
    }
    if (-not $pyCmd) {
        if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { throw 'Python >=3.10 fehlt und winget ist nicht verfügbar. Bitte Python installieren und erneut starten.' }
        Run winget @('install','--id','Python.Python.3.11','-e','--silent','--accept-package-agreements','--accept-source-agreements')
        Refresh-Path
        throw 'Python wurde installiert. Bitte install.ps1 erneut ausführen; der gespeicherte Backendwunsch bleibt erhalten.'
    }
    $venv = Join-Path $app '.pakachi\venvs\triposr'
    $repoVenv = Join-Path $trip '.venv\Scripts\python.exe'
    if ($state.python -and (Test-Path ([string]$state.python))) { $tp = [string]$state.python }
    elseif (Test-Path $repoVenv) { $tp = $repoVenv }
    elseif ($externalProvided) {
        $pythonChoice = Read-Host 'Python-Interpreter einer vorhandenen TripoSR-Umgebung (leer = separate PaKaChi-venv)'
        $tp = if ($pythonChoice) { [IO.Path]::GetFullPath($pythonChoice) } else { Join-Path $venv 'Scripts\python.exe' }
    } else { $tp = Join-Path $venv 'Scripts\python.exe' }
    if (-not (Test-Path $tp)) {
        New-Item -ItemType Directory -Force -Path (Split-Path $venv -Parent) | Out-Null
        Run $pyCmd (@($pyArgs) + @('-m','venv',$venv))
    }
    if (-not (Test-Path $tp)) { throw 'Isolierte TripoSR-Python-Umgebung konnte nicht erstellt werden.' }
    $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
    if (-not (Get-Command cl -ErrorAction SilentlyContinue) -and -not (Test-Path $vswhere)) {
        if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { throw 'Für native TripoSR-Abhängigkeiten fehlen C++-Buildwerkzeuge; winget ist nicht verfügbar.' }
        if (-not (Ask 'Visual Studio Build Tools 2022 (C++-Buildwerkzeuge) für fehlende TripoSR-Pakete installieren?')) { throw 'C++-Buildwerkzeuge werden für die lokale TripoSR-Einrichtung benötigt.' }
        Run winget @('install','--id','Microsoft.VisualStudio.2022.BuildTools','-e','--silent','--override','--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended','--accept-package-agreements','--accept-source-agreements')
    }
    & $tp -c 'import torch,tsr,rembg,xatlas,torchmcubes,PIL' 2>$null
    if ($LASTEXITCODE -ne 0) {
        & $tp -c 'import torch' 2>$null
        if ($LASTEXITCODE -ne 0) {
            Run $tp @('-m','pip','install','torch','torchvision','--index-url','https://download.pytorch.org/whl/cpu')
        }
        Run $tp @('-m','pip','install','-r',(Join-Path $trip 'requirements.txt'))
    }
    Run node @($stateScript,'--file',$stateFile,'--backend','local','--repo',$trip,'--python',$tp)
    Write-Host ('Lokales TripoSR bereit bzw. geprüft: ' + $trip) -ForegroundColor Green
} else {
    Write-Host 'API-Backend gewählt. TripoSR wird nicht installiert, verändert oder entfernt; vorhandene lokale Dateien bleiben erhalten.' -ForegroundColor Yellow
}

$dependencyScript = Join-Path $app 'scripts\installer-node-dependencies.mjs'
$dependencyAction = (& node $dependencyScript --root $app --check).Trim()
if ($dependencyAction -eq 'install') {
    Write-Host 'Node-Abhängigkeiten fehlen oder package-lock.json/Node-Version hat sich geändert; npm ci wird ausgeführt.'
    Run npm @('ci') $app
    Run node @($dependencyScript,'--root',$app,'--record')
} elseif ($dependencyAction -eq 'skip') {
    Write-Host 'Node-Abhängigkeiten sind unverändert; npm ci wird übersprungen.'
} else { throw 'Unbekannter Status der Node-Abhängigkeiten.' }
Run npm @('run','build') $app
$launcher = Join-Path $app 'start-pakachi.cmd'
Set-Content -Encoding ASCII $launcher ('@echo off' + [Environment]::NewLine + 'cd /d "' + $app + '"' + [Environment]::NewLine + 'call npm run local -- --open' + [Environment]::NewLine)
try {
    $desktop = [Environment]::GetFolderPath('Desktop')
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $desktop 'PaKaChi-SM.lnk'))
    $shortcut.TargetPath = $env:ComSpec
    $shortcut.Arguments = '/c "' + $launcher + '"'
    $shortcut.WorkingDirectory = $app
    $shortcut.Save()
} catch { Write-Warning ('Verknüpfung nicht erstellt. Startdatei: ' + $launcher) }
Write-Host ('PaKaChi installiert: ' + $app + '; TripoSR-Backend: ' + $selected) -ForegroundColor Green
if (Ask 'PaKaChi jetzt starten?') { Start-Process $launcher }
