$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$stationsFile = Join-Path $repoRoot 'stations.json'
$widgetDir = Join-Path $repoRoot 'widget'
$manifestFile = Join-Path $widgetDir 'manifest.json'
$indexFile = Join-Path $widgetDir 'index.html'
$generatedConfigFile = Join-Path $widgetDir 'scripts\stations-config.js'
$distDir = Join-Path $repoRoot 'dist'
$outFile = Join-Path $distDir 'xeneon-edge-radio.icuewidget'

if (-not (Test-Path $stationsFile)) {
    throw "Missing configuration file: $stationsFile"
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Get-BaseDomain {
    param([string]$HostName)
    $h = $HostName.ToLowerInvariant().TrimEnd('.')
    if ($h -match '^\d{1,3}(\.\d{1,3}){3}$') { return $h }
    $parts = $h.Split('.')
    if ($parts.Length -le 2) { return $h }
    $twoPartTlds = @('co.uk', 'org.uk', 'ac.uk', 'com.pl', 'net.pl', 'org.pl', 'com.au', 'com.br', 'co.jp')
    $lastTwo = "$($parts[$parts.Length - 2]).$($parts[$parts.Length - 1])"
    if ($twoPartTlds -contains $lastTwo -and $parts.Length -ge 3) {
        return "$($parts[$parts.Length - 3]).$lastTwo"
    }
    return $lastTwo
}

# 1. Load stations.json
$config = Get-Content -Raw -Encoding UTF8 $stationsFile | ConvertFrom-Json
if (-not $config.stations -or $config.stations.Count -eq 0) {
    throw "stations.json must contain a non-empty 'stations' array."
}

# 2. Generate widget/scripts/stations-config.js (works reliably over file:// inside QtWebEngine)
$stationsJson = ConvertTo-Json -InputObject @($config.stations) -Depth 6
$jsContent = "// Auto-generated from stations.json by build.ps1. Edit stations.json instead.`nwindow.RADIO_STATIONS = $stationsJson;`n"
[System.IO.File]::WriteAllText($generatedConfigFile, $jsContent, $utf8NoBom)

# 3. Sync URL domain permissions in widget/manifest.json (streams + nowPlaying metadata endpoints)
$domains = New-Object System.Collections.Generic.List[string]
foreach ($st in $config.stations) {
    foreach ($streamUrl in $st.streams) {
        $uri = [System.Uri]$streamUrl
        $base = Get-BaseDomain -HostName $uri.Host
        if (-not $domains.Contains($base)) {
            $domains.Add($base)
        }
    }
    if ($st.nowPlaying -and $st.nowPlaying.url) {
        $npUri = [System.Uri]$st.nowPlaying.url
        $npBase = Get-BaseDomain -HostName $npUri.Host
        if (-not $domains.Contains($npBase)) {
            $domains.Add($npBase)
        }
    }
    if ($st.nowPlaying -and $st.nowPlaying.fallbackUrl) {
        $fbUri = [System.Uri]$st.nowPlaying.fallbackUrl
        $fbBase = Get-BaseDomain -HostName $fbUri.Host
        if (-not $domains.Contains($fbBase)) {
            $domains.Add($fbBase)
        }
    }
}

$manifest = Get-Content -Raw -Encoding UTF8 $manifestFile | ConvertFrom-Json
$newPerms = @(
    [PSCustomObject]@{ type = 'speaker' }
)
foreach ($d in $domains) {
    $newPerms += [PSCustomObject]@{ type = 'url'; domain = $d }
}
$manifest | Add-Member -Force -MemberType NoteProperty -Name 'permissions' -Value $newPerms
$manifestJson = ($manifest | ConvertTo-Json -Depth 6) + "`n"
[System.IO.File]::WriteAllText($manifestFile, $manifestJson, $utf8NoBom)

# 4. Validate strict XML <head> in index.html
$html = [System.IO.File]::ReadAllText($indexFile, $utf8NoBom)
if (-not $html.StartsWith('<!DOCTYPE html>')) {
    throw "widget/index.html must start with uppercase <!DOCTYPE html> for iCUE import."
}
$headMatch = [regex]::Match($html, '<head>[\s\S]*?</head>')
if (-not $headMatch.Success) {
    throw "Could not find <head>...</head> in widget/index.html."
}
[void][xml]$headMatch.Value

# 5. Package widget/* into dist/xeneon-edge-radio.icuewidget (POSIX forward slashes at ZIP root)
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

Write-Host "Synced $($config.stations.Count) station(s) and $($domains.Count) stream domain(s) from stations.json."
Write-Host "Built package (v$($manifest.version)): $outFile"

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
