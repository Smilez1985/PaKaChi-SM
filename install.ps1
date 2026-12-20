# PaKaChi-SM Windows installer (idempotent bootstrap)
[CmdletBinding()] param([string]$InstallPath = '')
$ErrorActionPreference = 'Stop'
function Ask([string]$q) { $a=Read-Host ($q+' [J/n]'); return [string]::IsNullOrWhiteSpace($a) -or $a -match '^(j|ja|y|yes)$' }
function Run([string]$exe,[string[]]$args,[string]$cwd='') { if($cwd){Push-Location $cwd}; try { & $exe @args; if($LASTEXITCODE -ne 0){throw ($exe+' failed: '+$LASTEXITCODE)} } finally {if($cwd){Pop-Location}} }
Write-Host 'PaKaChi-SM – lokaler Windows-Installer' -ForegroundColor Green
if(-not $InstallPath){$d=Join-Path $env:LOCALAPPDATA 'PaKaChi-SM';$v=Read-Host ('Installationsort ['+$d+']');$InstallPath=if($v){$v}else{$d}}
$InstallPath=[IO.Path]::GetFullPath($InstallPath)
New-Item -ItemType Directory -Force -Path $InstallPath | Out-Null
if(-not (Ask ('Fehlende Komponenten installieren und PaKaChi unter '+$InstallPath+' einrichten?'))){exit 0}
if(-not (Get-Command winget -ErrorAction SilentlyContinue) -and (-not (Get-Command git -ErrorAction SilentlyContinue) -or -not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command py -ErrorAction SilentlyContinue))){throw 'winget fehlt. Bitte App Installer/Git/Node/Python bereitstellen und erneut starten.'}
if(-not (Get-Command git -ErrorAction SilentlyContinue)){Run winget @('install','--id','Git.Git','-e','--silent','--accept-package-agreements','--accept-source-agreements')}
$env:Path=[Environment]::GetEnvironmentVariable('Path','Machine')+';'+[Environment]::GetEnvironmentVariable('Path','User')
$nodeOk=$false;if(Get-Command node -ErrorAction SilentlyContinue){$nodeOk=[int]((node -p 'process.versions.node.split(".")[0]').Trim()) -ge 24}
if(-not $nodeOk){Run winget @('install','--id','OpenJS.NodeJS.24','-e','--silent','--accept-package-agreements','--accept-source-agreements');$env:Path=[Environment]::GetEnvironmentVariable('Path','Machine')+';'+[Environment]::GetEnvironmentVariable('Path','User')}
$pyCmd=$null;$pyArgs=@();if(Get-Command py -ErrorAction SilentlyContinue){foreach($v in @('-3.11','-3.10','-3')){& py $v -c 'import sys;raise SystemExit(sys.version_info < (3,10))' 2>$null;if($LASTEXITCODE -eq 0){$pyCmd='py';$pyArgs=@($v);break}}}
if(-not $pyCmd -and (Get-Command python -ErrorAction SilentlyContinue)){python -c 'import sys;raise SystemExit(sys.version_info < (3,10))' 2>$null;if($LASTEXITCODE -eq 0){$pyCmd='python'}}
if(-not $pyCmd){Run winget @('install','--id','Python.Python.3.10','-e','--silent','--accept-package-agreements','--accept-source-agreements');throw 'Python installiert. Bitte neues Terminal öffnen und install.ps1 erneut starten.'}
$vswhere=Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe';if(-not (Get-Command cl -ErrorAction SilentlyContinue) -and -not (Test-Path $vswhere)){if(-not (Get-Command winget -ErrorAction SilentlyContinue)){throw 'Für torchmcubes wird die Visual-C++-Build-Toolchain benötigt. Visual Studio Build Tools 2022 installieren.'};if(Ask 'Visual Studio Build Tools 2022 (C++-Buildwerkzeuge) für TripoSR installieren?'){Run winget @('install','--id','Microsoft.VisualStudio.2022.BuildTools','-e','--silent','--override','--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended','--accept-package-agreements','--accept-source-agreements')}else{throw 'C++-Buildwerkzeuge sind für torchmcubes erforderlich.'}}
$src=Split-Path -Parent $MyInvocation.MyCommand.Path
if((Test-Path (Join-Path $src 'package.json')) -and ((Resolve-Path $src).Path -eq (Resolve-Path $InstallPath).Path)){$app=$src}
elseif(Test-Path (Join-Path $InstallPath 'package.json')){$app=$InstallPath;Write-Host 'Bestehende Installation wird ohne Überschreiben lokaler Dateien wiederverwendet.'}
else{if((Get-ChildItem -Force $InstallPath|Measure-Object).Count){throw 'Zielordner nicht leer.'};Run git @('clone','--branch','develop','--depth','1','https://github.com/Smilez1985/PaKaChi-SM.git',$InstallPath);$app=$InstallPath}
$trip=Join-Path $app 'tools\TripoSR';$venv=Join-Path $trip '.venv'
if(-not (Test-Path (Join-Path $trip 'run.py'))){if(Test-Path $trip){throw 'TripoSR-Ziel existiert, ist aber kein erkanntes Repository.'};Run git @('clone','--depth','1','https://github.com/VAST-AI-Research/TripoSR.git',$trip)}
if(-not (Test-Path (Join-Path $venv 'Scripts\python.exe'))){& $pyCmd @($pyArgs) -m venv $venv;if($LASTEXITCODE -ne 0){throw 'Python-venv konnte nicht erstellt werden.'}}
$tp=Join-Path $venv 'Scripts\python.exe'
Run $tp @('-m','pip','install','--upgrade','pip','setuptools','wheel')
& $tp -c 'import torch' 2>$null;if($LASTEXITCODE -ne 0){Run $tp @('-m','pip','install','torch','torchvision','--index-url','https://download.pytorch.org/whl/cpu')}
Run $tp @('-m','pip','install','-r',(Join-Path $trip 'requirements.txt'))
Run npm @('ci') $app;Run npm @('run','build') $app
$launcher=Join-Path $app 'start-pakachi.cmd';Set-Content -Encoding ASCII $launcher ('@echo off'+[Environment]::NewLine+'cd /d "'+$app+'"'+[Environment]::NewLine+'call npm run local -- --open'+[Environment]::NewLine)
try{$desk=[Environment]::GetFolderPath('Desktop');$lnk=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $desk 'PaKaChi-SM.lnk'));$lnk.TargetPath=$env:ComSpec;$lnk.Arguments='/c "'+$launcher+'"';$lnk.WorkingDirectory=$app;$lnk.Save()}catch{Write-Warning ('Verknüpfung nicht erstellt. Startdatei: '+$launcher)}
Write-Host ('PaKaChi installiert: '+$app+'; TripoSR: '+$trip) -ForegroundColor Green
if(Ask 'PaKaChi jetzt starten?'){Start-Process $launcher}
