param(
  [string]$OutputDirectory
)

if (-not $env:SUPABASE_DB_URL) {
  throw 'Defina SUPABASE_DB_URL com a string de conexao do banco Supabase.'
}

$pgDump = Get-Command pg_dump -ErrorAction SilentlyContinue
if (-not $pgDump) {
  throw 'pg_dump nao foi encontrado. Instale o PostgreSQL client tools compativel com o servidor.'
}

if (-not $OutputDirectory) {
  $OutputDirectory = Join-Path (Split-Path -Parent $PSScriptRoot) 'backups'
}

$resolvedDirectory = [System.IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Path $resolvedDirectory -Force | Out-Null
$fileName = 'frota-{0}.dump' -f (Get-Date -Format 'yyyyMMdd-HHmmss')
$backupFile = Join-Path $resolvedDirectory $fileName

& $pgDump.Source --format=custom --no-owner --file=$backupFile $env:SUPABASE_DB_URL
if ($LASTEXITCODE -ne 0) {
  throw "pg_dump terminou com erro (codigo $LASTEXITCODE)."
}

Write-Output "Backup criado em $backupFile"
