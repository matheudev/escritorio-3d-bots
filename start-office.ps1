<#
  Escritório 3D da equipe de bots.
  .\start-office.ps1          instala as dependências locais se faltarem, sobe o servidor (só 127.0.0.1) em segundo
                              plano, grava o PID em office.pid e abre o navegador.
  .\start-office.ps1 -Stop    para o servidor.
  .\start-office.ps1 -NoBrowser   sobe sem abrir o navegador.
#>
param([switch]$Stop, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$pidFile = Join-Path $here 'office.pid'
$config = Get-Content (Join-Path $here 'config.json') -Raw | ConvertFrom-Json
$port = if ($env:OFFICE_PORT) { [int]$env:OFFICE_PORT } else { [int]$config.port }
$url = "http://127.0.0.1:$port/"

function Get-OfficeProcess {
  if (-not (Test-Path $pidFile)) { return $null }
  $id = [int](Get-Content $pidFile -Raw)
  $p = Get-Process -Id $id -ErrorAction SilentlyContinue
  if ($p -and $p.ProcessName -eq 'node') { return $p }
  return $null
}

if ($Stop) {
  $p = Get-OfficeProcess
  if ($p) { Stop-Process -Id $p.Id -Force; Write-Output "Escritório parado (PID $($p.Id))." }
  else { Write-Output 'O escritório não estava rodando.' }
  if (Test-Path $pidFile) { Remove-Item $pidFile -Force }
  return
}

$running = Get-OfficeProcess
if ($running) {
  Write-Output "Já está rodando (PID $($running.Id)) em $url"
} else {
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) { throw 'Node.js não encontrado no PATH.' }
  if (-not (Test-Path (Join-Path $here 'node_modules\better-sqlite3')) -or -not (Test-Path (Join-Path $here 'node_modules\three'))) {
    Write-Output 'Instalando dependências locais (só nesta pasta)...'
    Push-Location $here
    try { & npm install --no-audit --no-fund --loglevel=error | Out-Null } finally { Pop-Location }
  }
  $log = Join-Path $here 'office.log'
  $p = Start-Process -FilePath $node -ArgumentList 'server.js' -WorkingDirectory $here -WindowStyle Hidden `
       -RedirectStandardOutput $log -RedirectStandardError (Join-Path $here 'office.err.log') -PassThru
  Set-Content -Path $pidFile -Value $p.Id
  $ok = $false
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 300
    try { Invoke-WebRequest -Uri "$($url)api/state" -UseBasicParsing -TimeoutSec 3 | Out-Null; $ok = $true; break } catch { }
    if ($p.HasExited) { break }
  }
  if (-not $ok) { throw "O servidor não respondeu. Veja $log e office.err.log." }
  Write-Output "Escritório no ar em $url (PID $($p.Id)). Para parar: .\start-office.ps1 -Stop"
}
if (-not $NoBrowser) { Start-Process $url }
