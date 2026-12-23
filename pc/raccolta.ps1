# Giro di raccolta dal PC di casa: legge solo le agenzie che bloccano i server di GitHub
# (Tempocasa, SIM, Consorzio), manda le notifiche e pubblica docs/data.json su GitHub.
# Lo lancia l'attivita' pianificata "Case Novara" ogni ora. Questa cartella e' solo per la raccolta:
# eventuali modifiche fatte a mano qui vengono sovrascritte da GitHub a ogni giro.
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$log = Join-Path $PSScriptRoot 'raccolta.log'
function Log($m) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $m" | Out-File -FilePath $log -Append -Encoding utf8 }

# Tiene il log corto (ultime 2000 righe).
if ((Test-Path $log) -and (Get-Item $log).Length -gt 500KB) { Get-Content $log -Tail 2000 | Set-Content $log -Encoding utf8 }

# Impostazioni locali (argomento ntfy per le notifiche): pc\pc.env, una riga NOME=valore.
$envFile = Join-Path $PSScriptRoot 'pc.env'
if (Test-Path $envFile) {
  Get-Content $envFile | Where-Object { $_ -match '^\s*([A-Z_]+)\s*=\s*(.*)$' } | ForEach-Object {
    [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2].Trim(), 'Process')
  }
}
$env:PAGE_URL = 'https://davidegt86.github.io/case-novara/'

Log 'inizio giro'
for ($i = 1; $i -le 3; $i++) {
  git fetch -q origin main 2>&1 | Out-Null
  git reset -q --hard origin/main 2>&1 | Out-Null
  node src/collect.js --solo-pc 2>&1 | Out-File -FilePath $log -Append -Encoding utf8
  git add docs/data.json
  git diff --cached --quiet
  if ($LASTEXITCODE -eq 0) { Log 'nessuna novita''' ; exit 0 }
  git commit -qm "Dati PC $(Get-Date -Format 'yyyy-MM-ddTHH:mm')" 2>&1 | Out-Null
  git push -q origin HEAD:main 2>&1 | Out-File -FilePath $log -Append -Encoding utf8
  if ($LASTEXITCODE -eq 0) { Log 'pubblicato su GitHub'; exit 0 }
  Log "push rifiutato (giro di GitHub appena pubblicato?), riprovo ($i/3)"
}
Log 'non sono riuscito a pubblicare dopo 3 tentativi'
exit 1
