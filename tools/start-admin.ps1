[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$rootDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$toolsDir = Join-Path $rootDir '.tools'
$nodeCacheDir = Join-Path $toolsDir 'node'
$downloadDir = Join-Path $toolsDir 'downloads'
$logDir = Join-Path $toolsDir 'logs'
$requiredMajor = [int](Get-Content -LiteralPath (Join-Path $rootDir '.nvmrc') -Raw).Trim()

[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
try { $Host.UI.RawUI.WindowTitle = 'Blog Admin Launcher' } catch {}

function Write-Step([string]$message) {
  Write-Host "`n==> $message" -ForegroundColor Cyan
}

function Get-NodeVersion([string]$nodePath) {
  try {
    return (& $nodePath -p "process.versions.node" 2>$null | Select-Object -First 1).Trim()
  } catch {
    return $null
  }
}

function Find-CompatibleNode {
  $candidates = @()
  $systemNode = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($systemNode) { $candidates += $systemNode.Source }

  if (Test-Path -LiteralPath $nodeCacheDir) {
    $candidates += Get-ChildItem -LiteralPath $nodeCacheDir -Filter node.exe -File -Recurse -ErrorAction SilentlyContinue |
      Select-Object -ExpandProperty FullName
  }

  foreach ($candidate in $candidates) {
    $version = Get-NodeVersion $candidate
    if ($version -and [int]($version.Split('.')[0]) -eq $requiredMajor) {
      return [pscustomobject]@{ Path = $candidate; Version = $version }
    }
  }
  return $null
}

function Install-PortableNode {
  Write-Step "Node.js $requiredMajor was not found. Downloading an official portable build"
  New-Item -ItemType Directory -Path $nodeCacheDir, $downloadDir -Force | Out-Null

  $architecture = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
  if ($architecture -notin @('x64', 'arm64')) {
    throw "Unsupported Windows architecture: $architecture. Install Node.js $requiredMajor manually."
  }

  $releases = Invoke-RestMethod -Uri 'https://nodejs.org/dist/index.json' -UseBasicParsing
  $release = $releases | Where-Object {
    $_.version -match "^v$requiredMajor\." -and $_.lts -and $_.files -contains "win-$architecture-zip"
  } | Select-Object -First 1
  if (-not $release) { throw "No Windows $architecture / v$requiredMajor build is available from nodejs.org." }

  $version = [string]$release.version
  $archiveName = "node-$version-win-$architecture.zip"
  $releaseUrl = "https://nodejs.org/dist/$version"
  $archivePath = Join-Path $downloadDir $archiveName
  $checksumPath = Join-Path $downloadDir "$version-SHASUMS256.txt"

  Invoke-WebRequest -Uri "$releaseUrl/SHASUMS256.txt" -OutFile $checksumPath -UseBasicParsing
  if (-not (Test-Path -LiteralPath $archivePath)) {
    Invoke-WebRequest -Uri "$releaseUrl/$archiveName" -OutFile $archivePath -UseBasicParsing
  }

  $checksumLine = Get-Content -LiteralPath $checksumPath | Where-Object { $_ -match "\s+$([regex]::Escape($archiveName))$" } | Select-Object -First 1
  if (-not $checksumLine) { throw "The official checksum list does not contain $archiveName." }
  $expectedHash = ($checksumLine -split '\s+')[0].ToUpperInvariant()
  $actualHash = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToUpperInvariant()
  if ($actualHash -ne $expectedHash) {
    Remove-Item -LiteralPath $archivePath
    throw 'The downloaded Node.js archive failed SHA-256 verification. It was removed; run the launcher again.'
  }

  $targetDir = Join-Path $nodeCacheDir "node-$version-win-$architecture"
  if (-not (Test-Path -LiteralPath (Join-Path $targetDir 'node.exe'))) {
    $extractDir = Join-Path $nodeCacheDir ("extract-" + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $extractDir | Out-Null
    Expand-Archive -LiteralPath $archivePath -DestinationPath $extractDir
    Move-Item -LiteralPath (Join-Path $extractDir "node-$version-win-$architecture") -Destination $targetDir
    Remove-Item -LiteralPath $extractDir
  }

  return [pscustomobject]@{ Path = (Join-Path $targetDir 'node.exe'); Version = $version.TrimStart('v') }
}

function Test-AdminServer([int]$port) {
  try {
    $session = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/session" -TimeoutSec 1
    $workspaceProperty = $session.PSObject.Properties['workspace']
    return [bool]$session.csrfToken -and $workspaceProperty -and $workspaceProperty.Value -eq $rootDir
  } catch {
    return $false
  }
}

function Test-PortInUse([int]$port) {
  $client = [System.Net.Sockets.TcpClient]::new()
  try {
    $task = $client.ConnectAsync('127.0.0.1', $port)
    return $task.Wait(250) -and $client.Connected
  } catch {
    return $false
  } finally {
    $client.Dispose()
  }
}

try {
  Set-Location -LiteralPath $rootDir
  New-Item -ItemType Directory -Path $toolsDir, $logDir -Force | Out-Null

  Write-Step 'Checking the local environment'
  $node = Find-CompatibleNode
  if (-not $node) { $node = Install-PortableNode }
  Write-Host "Node.js $($node.Version) is ready" -ForegroundColor Green

  $nodeDir = Split-Path -Parent $node.Path
  $env:Path = "$nodeDir;$env:Path"
  $npmPath = Join-Path $nodeDir 'npm.cmd'
  if (-not (Test-Path -LiteralPath $npmPath)) {
    $npmCommand = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not $npmCommand) { throw 'Node.js was found, but npm.cmd is unavailable.' }
    $npmPath = $npmCommand.Source
  }

  $lockPath = Join-Path $rootDir 'package-lock.json'
  $dependencyStamp = Join-Path $toolsDir 'dependencies.sha256'
  $dependencyKey = "$($node.Version)|$((Get-FileHash -LiteralPath $lockPath -Algorithm SHA256).Hash)"
  $installedKey = if (Test-Path -LiteralPath $dependencyStamp) { (Get-Content -LiteralPath $dependencyStamp -Raw).Trim() } else { '' }
  $hexoCommand = Join-Path $rootDir 'node_modules\.bin\hexo.cmd'

  if ($installedKey -ne $dependencyKey -or -not (Test-Path -LiteralPath $hexoCommand)) {
    Write-Step 'Installing project dependencies (first launch or lockfile changed)'
    & $npmPath ci --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed. npm exit code: $LASTEXITCODE" }
    Set-Content -LiteralPath $dependencyStamp -Value $dependencyKey -Encoding ascii
  } else {
    Write-Host 'Project dependencies are ready' -ForegroundColor Green
  }

  $gitCommand = Get-Command git.exe -ErrorAction SilentlyContinue
  if (-not $gitCommand) {
    Write-Warning 'Git was not found. Editing works, but one-click publishing requires Git for Windows.'
  } else {
    Write-Host "Git is ready: $($gitCommand.Source)" -ForegroundColor Green
  }

  $port = $null
  foreach ($candidatePort in 4173..4190) {
    if (Test-AdminServer $candidatePort) {
      $port = $candidatePort
      Write-Host "An existing admin server is ready on port $port" -ForegroundColor Green
      break
    }
  }

  if (-not $port) {
    foreach ($candidatePort in 4173..4190) {
      if (-not (Test-PortInUse $candidatePort)) { $port = $candidatePort; break }
    }
    if (-not $port) { throw 'All ports from 4173 through 4190 are occupied.' }

    Write-Step "Starting the local admin server on port $port"
    $env:BLOG_ADMIN_PORT = [string]$port
    $stdoutLog = Join-Path $logDir 'admin-output.log'
    $stderrLog = Join-Path $logDir 'admin-error.log'
    $process = Start-Process -FilePath $node.Path -ArgumentList @('admin/server.mjs') -WorkingDirectory $rootDir `
      -WindowStyle Hidden -RedirectStandardOutput $stdoutLog -RedirectStandardError $stderrLog -PassThru
    Set-Content -LiteralPath (Join-Path $toolsDir 'admin.pid') -Value $process.Id -Encoding ascii

    $ready = $false
    foreach ($attempt in 1..60) {
      Start-Sleep -Milliseconds 250
      if (Test-AdminServer $port) { $ready = $true; break }
      if ($process.HasExited) { break }
    }
    if (-not $ready) {
      $details = if (Test-Path -LiteralPath $stderrLog) { (Get-Content -LiteralPath $stderrLog -Tail 12) -join "`n" } else { 'No error log was produced.' }
      throw "The admin server did not become ready. Log:`n$details"
    }
  }

  $url = "http://127.0.0.1:$port/"
  Write-Step 'The admin console is ready. Opening your browser'
  Start-Process $url
  Write-Host $url -ForegroundColor Green
  Write-Host 'Next time, double-click the same BAT file again.' -ForegroundColor DarkGray
  Start-Sleep -Seconds 2
  exit 0
} catch {
  Write-Host "`nStartup failed: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "Logs: $logDir" -ForegroundColor Yellow
  exit 1
}
