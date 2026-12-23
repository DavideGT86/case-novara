# Installa la raccolta dal PC di casa per Case Novara.
# Da PowerShell:  irm https://raw.githubusercontent.com/DavideGT86/case-novara/main/pc/installa.ps1 | iex
# Fa tutto una volta sola: scarica il progetto, chiede l'argomento ntfy, prova un giro e
# crea l'attivita' pianificata "Case Novara" che gira ogni ora mentre il PC e' acceso.
$ErrorActionPreference = 'Stop'
$repo = 'https://github.com/DavideGT86/case-novara.git'
$dir = Join-Path $HOME 'case-novara'

function Need($cmd, $how) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { Write-Host "Manca $cmd. $how" -ForegroundColor Red; throw "manca $cmd" }
}
Need git 'Installalo con:  winget install Git.Git   poi riapri PowerShell e rilancia questo comando.'
Need node 'Installalo con:  winget install OpenJS.NodeJS.LTS   poi riapri PowerShell e rilancia questo comando.'
$nodeMajor = [int]((node -v).TrimStart('v').Split('.')[0])
if ($nodeMajor -lt 20) { Write-Host "Serve Node 20 o piu' recente (hai $(node -v)): winget upgrade OpenJS.NodeJS.LTS" -ForegroundColor Red; throw 'node vecchio' }

if (Test-Path (Join-Path $dir '.git')) { Write-Host "Progetto gia' presente in $dir, lo aggiorno"; git -C $dir fetch -q origin main; git -C $dir reset -q --hard origin/main }
else { Write-Host "Scarico il progetto in $dir"; git clone -q $repo $dir }

$envFile = Join-Path $dir 'pc\pc.env'
if (-not (Test-Path $envFile)) {
  Write-Host ''
  Write-Host "Argomento ntfy delle notifiche: e' il nome dell'argomento a cui sei iscritto nell'app ntfy sul telefono" -ForegroundColor Cyan
  Write-Host '(lo stesso del segreto NTFY_TOPIC su GitHub).' -ForegroundColor Cyan
  $topic = Read-Host 'Argomento ntfy'
  "NTFY_TOPIC=$($topic.Trim())" | Set-Content -Path $envFile -Encoding ascii
}

git -C $dir config user.name 'raccolta-pc'
git -C $dir config user.email 'raccolta-pc@users.noreply.github.com'

Write-Host ''
Write-Host 'Primo giro di prova (qualche minuto). La prima volta Git puo'' aprire il browser per farti accedere a GitHub: accedi con DavideGT86.' -ForegroundColor Cyan
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $dir 'pc\raccolta.ps1')
Get-Content (Join-Path $dir 'pc\raccolta.log') -Tail 15

$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$dir\pc\raccolta.ps1`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(5) -RepetitionInterval (New-TimeSpan -Hours 1)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'Case Novara' -Action $action -Trigger $trigger -Settings $settings -Description 'Raccolta annunci Tempocasa, SIM e Consorzio per Case Novara' -Force | Out-Null

Write-Host ''
Write-Host "Fatto. L'attivita' 'Case Novara' gira ogni ora mentre il PC e' acceso." -ForegroundColor Green
Write-Host "Log: $dir\pc\raccolta.log   -   Per toglierla:  Unregister-ScheduledTask -TaskName 'Case Novara'"
