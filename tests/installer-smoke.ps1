# Windows integration test. Do not run on top of a user's installation.
param([string]$PreviousInstaller)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$package = Get-Content -LiteralPath 'package.json' -Raw -Encoding UTF8 | ConvertFrom-Json
$setup = (Resolve-Path -LiteralPath "release\Project-WMB-$($package.version)-x64-Setup.exe").Path
$guid = 'b6a04305-fd32-55f5-83e1-eabd22c75f55'
$installKey = "HKCU:\Software\$guid"
$uninstallKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\$guid"
$installDir = Join-Path $env:LOCALAPPDATA 'Programs\project-wmb'
$exe = Join-Path $installDir 'Project WMB.exe'
$uninstaller = Join-Path $installDir 'Uninstall Project WMB.exe'
$desktop = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Project WMB.lnk'
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'Project WMB.lnk'
$cache = Join-Path $env:LOCALAPPDATA 'project-wmb-updater\installer.exe'
$personal = Join-Path $env:APPDATA 'project-wmb\wmb.sqlite'
$staging = (Resolve-Path -LiteralPath 'build-seed').Path
$root = Join-Path $staging ('installer-test-' + [Guid]::NewGuid().ToString('N'))
$profile = Join-Path $root 'project-wmb'
$db = Join-Path $profile 'wmb.sqlite'

function Assert-Equal($actual, $expected, $label) {
    if ($actual -ne $expected) { throw "$label expected '$expected', found '$actual'" }
}

function Assert-Closed {
    if (Get-Process -Name 'Project WMB' -ErrorAction SilentlyContinue) { throw 'Project WMB is running' }
}

function Get-WmbDigest($path) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead($path)
    try { return [BitConverter]::ToString($sha.ComputeHash($stream)) }
    finally { $stream.Dispose(); $sha.Dispose() }
}

function Assert-Metadata($path, $version) {
    $info = (Get-Item -LiteralPath $path).VersionInfo
    Assert-Equal $info.CompanyName 'Roger Ramirez' $path
    Assert-Equal $info.ProductName 'Project WMB' $path
    Assert-Equal $info.FileVersion $version $path
}

function Get-ProfileStamp {
    if (Test-Path -LiteralPath $personal) {
        return (Get-Item -LiteralPath $personal).LastWriteTimeUtc.Ticks
    }
    return 0
}

function Invoke-Setup($path) {
    Assert-Closed
    $version = (Get-Item -LiteralPath $path).VersionInfo.FileVersion
    Write-Host "Installing $version"
    $process = Start-Process -FilePath $path -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
    Assert-Equal $process.ExitCode 0 'Setup exit'
    Assert-Equal (Get-ItemProperty -LiteralPath $installKey).InstallLocation $installDir 'InstallLocation'
    $entry = Get-ItemProperty -LiteralPath $uninstallKey
    Assert-Equal $entry.Publisher 'Roger Ramirez' 'Publisher'
    Assert-Equal $entry.DisplayName 'Project WMB' 'Installed Apps'
    Assert-Equal $entry.DisplayVersion $version 'Installed Apps version'
    Assert-Equal $entry.QuietUninstallString ('"' + $uninstaller + '" /currentuser /S') 'QuietUninstallString'
    Assert-Metadata $exe $version
    Assert-Metadata $uninstaller $version
    foreach ($shortcut in $desktop, $menu) {
        if (!(Test-Path -LiteralPath $shortcut -PathType Leaf)) { throw "Missing $shortcut" }
        $link = $shell.CreateShortcut($shortcut)
        Assert-Equal $link.TargetPath $exe $shortcut
        Assert-Equal $link.Arguments '' 'Shortcut arguments'
        Assert-Equal ($link.IconLocation -replace ',\s*0$', '') $exe 'Shortcut icon'
        Write-Host "$shortcut -> $($link.TargetPath)"
    }
    Write-Host "$($entry.DisplayName) $version / Publisher $($entry.Publisher)"
    if ($version -eq $package.version) {
        node tests/windows-icon.mjs $path $exe $uninstaller
        Assert-Equal $LASTEXITCODE 0 'Windows x64 and icon checks'
    }
}

function Test-InstalledProfile($shortcut, $mode, $dataDir = $profile) {
    # Resolve the real shortcut and add only an isolated profile argument.
    $target = $shell.CreateShortcut($shortcut).TargetPath
    Assert-Equal $target $exe 'Shortcut launch target'
    $app = Start-Process -FilePath $target -ArgumentList ('--user-data-dir="' + $dataDir + '"') -WindowStyle Hidden -PassThru
    $null = $app.Handle
    $deadline = (Get-Date).AddSeconds(90)
    do {
        Start-Sleep -Milliseconds 250
        $app.Refresh()
        if ($app.HasExited -or (Get-Date) -gt $deadline) { throw 'Installed control did not start' }
    } until ($app.MainWindowTitle -eq 'Project WMB')
    powershell.exe -NoProfile -File "$PSScriptRoot\confirm-portable.ps1" -Executable $target -Choice Cerrar
    Assert-Equal $LASTEXITCODE 0 'Native close confirmation'
    if (!$app.WaitForExit(30000)) { throw 'Shutdown timed out' }
    Assert-Equal $app.ExitCode 0 'Application exit'
    Assert-Equal (Get-ProfileStamp) $stamp 'Personal database stamp'
    node tests/installer-profile.mjs $mode $dataDir
    Assert-Equal $LASTEXITCODE 0 'Library check'
}

function Uninstall-TestCopy {
    Assert-Closed
    Assert-Equal (Get-ItemProperty -LiteralPath $installKey).InstallLocation $installDir 'Test installation'
    $process = Start-Process -FilePath $uninstaller -ArgumentList '/currentuser /S' -WindowStyle Hidden -Wait -PassThru
    Assert-Equal $process.ExitCode 0 'Uninstaller exit'
    foreach ($path in $installDir, $desktop, $menu, $installKey, $uninstallKey) {
        if (Test-Path -LiteralPath $path) { throw "Uninstaller left $path" }
    }
    Assert-Equal (Get-ProfileStamp) $stamp 'Personal database stamp'
    Write-Host 'Uninstalled test copy, removed both shortcuts and registry entries'
}

$first = $setup
Assert-Metadata $setup $package.version
if ($PreviousInstaller) {
    $first = (Resolve-Path -LiteralPath $PreviousInstaller).Path
    $oldVersion = (Get-Item -LiteralPath $first).VersionInfo.FileVersion
    Assert-Metadata $first $oldVersion
    if ([version]$oldVersion -ge [version]$package.version) { throw 'Expected an older Setup' }
}
Assert-Closed
foreach ($path in $installKey, $uninstallKey, $installDir, $desktop, $menu, $cache,
    "HKLM:\Software\$guid", "HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\$guid") {
    if (Test-Path -LiteralPath $path) { throw "Existing item, refusing to overwrite $path" }
}
$stamp = Get-ProfileStamp
$shell = New-Object -ComObject WScript.Shell
$cacheDir = Split-Path -Parent $cache
$hadCacheDir = Test-Path -LiteralPath $cacheDir
$hashes = @((Get-WmbDigest $first), (Get-WmbDigest $setup))
New-Item -ItemType Directory -Path $root | Out-Null
try {
    Invoke-Setup $first
    Test-InstalledProfile $desktop 'initialize'
    $before = Get-WmbDigest $db

    Invoke-Setup $setup
    Assert-Equal (Get-WmbDigest $db) $before 'Database after update'
    Test-InstalledProfile $menu 'verify'
    $before = Get-WmbDigest $db

    Uninstall-TestCopy
    Assert-Equal (Get-WmbDigest $db) $before 'Database after uninstall'
    Invoke-Setup $setup
    Assert-Equal (Get-WmbDigest $db) $before 'Database after reinstall'
    Test-InstalledProfile $desktop 'verify'
    if ($PreviousInstaller) {
        # Exercise the new release's own seed, too, independently of the old profile.
        Test-InstalledProfile $menu 'initialize' (Join-Path $root 'clean-project-wmb')
    }
} finally {
    if ((Test-Path -LiteralPath $uninstaller) -and (Test-Path -LiteralPath $installKey)) {
        Uninstall-TestCopy
    }
    # NSIS caches the last installer for differential upgrades. Remove only our exact copy.
    if ((Test-Path -LiteralPath $cache) -and ((Get-WmbDigest $cache) -in $hashes)) {
        Remove-Item -LiteralPath $cache
        if (!$hadCacheDir -and !(Get-ChildItem -LiteralPath $cacheDir -Force)) {
            Remove-Item -LiteralPath $cacheDir
        }
    }
    $item = Get-Item -LiteralPath $root
    if ($item.Parent.FullName -ne $staging -or $item.Name -notmatch '^installer-test-[a-f0-9]{32}$' -or
        ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Unsafe test directory' }
    Remove-Item -LiteralPath $item.FullName -Recurse -Force
}
Write-Host 'Clean install, update, reinstall and data preservation OK'
