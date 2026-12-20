param(
    [switch]$Desktop,
    [switch]$NoAutoStart,
    [switch]$Uninstall
)

$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$LauncherPath = Join-Path $RepoRoot "muster_app.pyw"
$IconPath = Join-Path $RepoRoot "frontend\public\favicon.ico"

if (-not (Test-Path $LauncherPath)) {
    throw "Launcher not found at $LauncherPath"
}

$StartMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
$StartupDir = Join-Path $StartMenuDir "Startup"
$DesktopDir = [Environment]::GetFolderPath("Desktop")

$StartMenuShortcut = Join-Path $StartMenuDir "Muster.lnk"
$StartupShortcut = Join-Path $StartupDir "Muster Server.lnk"
$DesktopShortcut = Join-Path $DesktopDir "Muster.lnk"

if ($Uninstall) {
    foreach ($p in @($StartMenuShortcut, $StartupShortcut, $DesktopShortcut)) {
        if (Test-Path $p) {
            Remove-Item $p -Force
            Write-Host "Removed shortcut: $p"
        }
    }
    exit 0
}

$PythonExe = (Get-Command pythonw.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1)
if (-not $PythonExe) {
    $PythonCmd = (Get-Command python.exe -ErrorAction Stop | Select-Object -ExpandProperty Source -First 1)
    $Candidate = Join-Path (Split-Path $PythonCmd -Parent) "pythonw.exe"
    $PythonExe = if (Test-Path $Candidate) { $Candidate } else { $PythonCmd }
}

$WshShell = New-Object -ComObject WScript.Shell

function New-MusterShortcut {
    param(
        [string]$Path,
        [string]$Arguments,
        [string]$Description
    )
    $Shortcut = $WshShell.CreateShortcut($Path)
    $Shortcut.TargetPath = $PythonExe
    $Shortcut.Arguments = $Arguments
    $Shortcut.WorkingDirectory = $RepoRoot
    $Shortcut.Description = $Description
    $Shortcut.WindowStyle = 7
    if (Test-Path $IconPath) {
        $Shortcut.IconLocation = "$IconPath,0"
    }
    $Shortcut.Save()
    Write-Host "Created shortcut: $Path"
}

New-MusterShortcut `
    -Path $StartMenuShortcut `
    -Arguments "`"$LauncherPath`"" `
    -Description "Launch Muster Personal Knowledge Base"

if (-not $NoAutoStart) {
    New-MusterShortcut `
        -Path $StartupShortcut `
        -Arguments "`"$LauncherPath`" --server-only" `
        -Description "Start Muster local background server on Windows login"
}

if ($Desktop) {
    New-MusterShortcut `
        -Path $DesktopShortcut `
        -Arguments "`"$LauncherPath`"" `
        -Description "Launch Muster Personal Knowledge Base"
}
