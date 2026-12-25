#Requires -Version 5.1
#Requires -RunAsAdministrator
<#
.SYNOPSIS
Installs the agent that lets the Uranium WOL app check, restart and shut down this computer.

.DESCRIPTION
Copies the agent to Program Files, opens its port to the local network and Tailscale, starts it with Windows, and
prints the setup link for the phone. Run it again to update the agent. The secret stays the same.

.PARAMETER Uninstall
Removes the task, the firewall rule and the folder with the secret.

.EXAMPLE
powershell -ExecutionPolicy Bypass -File install.ps1
#>
param([switch]$Uninstall)

$ErrorActionPreference = 'Stop'
$name = 'Uranium WOL Agent'
$folder = Join-Path $env:ProgramFiles 'Uranium WOL Agent'
$script = Join-Path $folder 'uranium_agent.py'
$port = 8750

function Remove-Agent {
    $task = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
    if ($task) {
        $task | Stop-ScheduledTask
        $task | Unregister-ScheduledTask -Confirm:$false
    }
    Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue | Remove-NetFirewallRule
}

# The agent runs as SYSTEM. A Python that any program of the user can overwrite would hand SYSTEM to that program.
function Find-Python {
    $found = Get-ChildItem "$env:ProgramFiles\Python3*\python.exe" -ErrorAction SilentlyContinue |
        Where-Object { [version]$_.VersionInfo.ProductVersion -ge [version]'3.10' } |
        Sort-Object { [version]$_.VersionInfo.ProductVersion } | Select-Object -Last 1
    if (-not $found) {
        throw 'Python 3.10 or newer has to be installed for all users. Try: winget install Python.Python.3.13 --scope machine'
    }
    $found.FullName
}

if ($Uninstall) {
    Remove-Agent
    if (Test-Path $folder) { Remove-Item $folder -Recurse -Force }
    Write-Host 'Removed.'
    return
}

$python = Find-Python
Remove-Agent
function Get-Listener { Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1 }
# An agent that was just stopped needs a moment to let go of the port
for ($i = 0; $i -lt 10 -and (Get-Listener); $i++) { Start-Sleep -Milliseconds 500 }
$other = Get-Listener
if ($other) { throw "Port $port is already used by $((Get-Process -Id $other.OwningProcess).ProcessName)." }

New-Item -ItemType Directory -Force $folder | Out-Null
# Only SYSTEM (S-1-5-18) and administrators (S-1-5-32-544) can read the secret. The names differ per Windows language.
icacls $folder /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE) { throw "Could not lock down $folder." }
Copy-Item (Join-Path $PSScriptRoot 'uranium_agent.py') $script -Force

# Home networks are often marked as public, so the rule limits the addresses and not the profile
$rule = @{
    DisplayName   = $name
    Direction     = 'Inbound'
    Protocol      = 'TCP'
    LocalPort     = $port
    Program       = $python
    RemoteAddress = 'LocalSubnet', '100.64.0.0/10'
    Action        = 'Allow'
}
New-NetFirewallRule @rule | Out-Null

$settings = @{
    AllowStartIfOnBatteries    = $true
    DontStopIfGoingOnBatteries = $true
    StartWhenAvailable         = $true
    ExecutionTimeLimit         = [TimeSpan]::Zero
    RestartCount               = 999
    RestartInterval            = New-TimeSpan -Minutes 1
}
$task = @{
    TaskName  = $name
    Action    = New-ScheduledTaskAction -Execute $python -Argument "-I -B `"$script`" serve" -WorkingDirectory $folder
    Trigger   = New-ScheduledTaskTrigger -AtStartup
    Principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
    Settings  = New-ScheduledTaskSettingsSet @settings
}
Register-ScheduledTask @task | Out-Null

# Makes the secret on the first run, before the agent starts
$link = & $python -I -B $script link
if ($LASTEXITCODE) { throw 'The agent could not make a setup link.' }
Start-ScheduledTask $name

Write-Host "`nThe agent is running. Copy this link to the phone and tap 'Paste the setup link' in the app."
Write-Host "It contains the secret, so do not leave it in a chat.`n"
Write-Host $link
