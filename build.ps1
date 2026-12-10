$ErrorActionPreference = 'Stop'

Write-Host "Building and packaging Corsair XENEON EDGE Radio widget via Vite+..."
vp run package
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}
