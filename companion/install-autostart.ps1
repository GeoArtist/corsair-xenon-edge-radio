$ErrorActionPreference = 'Stop'

$companionDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$batPath = Join-Path $companionDir 'start-audio-bridge.bat'
$startupDir = [Environment]::GetFolderPath('Startup')
$shortcutPath = Join-Path $startupDir 'XeneonEdgeRadioAudioBridge.lnk'

$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($shortcutPath)
$sc.TargetPath = $batPath
$sc.WorkingDirectory = $companionDir
$sc.WindowStyle = 7
$sc.Description = 'Corsair XENEON EDGE Radio - Windows Core Audio Bridge'
$sc.Save()

Write-Host "Installed startup shortcut: $shortcutPath"
Start-Process -FilePath $batPath -WindowStyle Hidden
Write-Host "Started Windows Audio Bridge in background on port 47821."
