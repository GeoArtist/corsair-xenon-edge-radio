$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$widgetDir = Join-Path $repoRoot 'widget'
$distDir = Join-Path $repoRoot 'dist'
$outFile = Join-Path $distDir 'xeneon-edge-radio-v2.icuewidget'

if (-not (Test-Path $distDir)) {
    New-Item -ItemType Directory -Path $distDir | Out-Null
}
if (Test-Path $outFile) {
    Remove-Item -Force $outFile
}

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$zip = [System.IO.Compression.ZipFile]::Open($outFile, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    $files = Get-ChildItem -Path $widgetDir -Recurse -File
    foreach ($file in $files) {
        $relPath = $file.FullName.Substring($widgetDir.Length + 1).Replace('\', '/')
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $zip,
            $file.FullName,
            $relPath,
            [System.IO.Compression.CompressionLevel]::Optimal
        ) | Out-Null
    }
}
finally {
    $zip.Dispose()
}

Write-Host "Built package: $outFile"
$verify = [System.IO.Compression.ZipFile]::OpenRead($outFile)
try {
    Write-Host "Archive entries:"
    foreach ($entry in $verify.Entries) {
        Write-Host ("  - {0} ({1} bytes)" -f $entry.FullName, $entry.Length)
    }
}
finally {
    $verify.Dispose()
}
