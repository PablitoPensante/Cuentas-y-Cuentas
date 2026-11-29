#requires -RunAsAdministrator

$ErrorActionPreference = 'Stop'

$ruleName = 'Cuentas App - Puerto 5173'
$interfaceAliases = @('Ethernet 2', 'Wi-Fi 2')

foreach ($interfaceAlias in $interfaceAliases) {
  Get-NetAdapter -Name $interfaceAlias -ErrorAction Stop | Out-Null
}

$rule = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue

if ($null -eq $rule) {
  $rule = New-NetFirewallRule `
    -DisplayName $ruleName `
    -Description 'Acceso al servidor local de Vite solo desde la subred local por Ethernet o Wi-Fi.' `
    -Enabled True `
    -Direction Inbound `
    -Action Allow `
    -Profile Private, Public `
    -InterfaceAlias $interfaceAliases `
    -Protocol TCP `
    -LocalPort 5173 `
    -RemoteAddress LocalSubnet
} else {
  $rule | Set-NetFirewallRule `
    -Enabled True `
    -Direction Inbound `
    -Action Allow `
    -Profile Private, Public `
    -InterfaceAlias $interfaceAliases

  $rule | Get-NetFirewallPortFilter | Set-NetFirewallPortFilter `
    -Protocol TCP `
    -LocalPort 5173 `
    -RemotePort Any

  $rule | Get-NetFirewallAddressFilter | Set-NetFirewallAddressFilter `
    -LocalAddress Any `
    -RemoteAddress LocalSubnet
}

$configuredRule = Get-NetFirewallRule -DisplayName $ruleName
$portFilter = $configuredRule | Get-NetFirewallPortFilter
$addressFilter = $configuredRule | Get-NetFirewallAddressFilter
$interfaceFilter = $configuredRule | Get-NetFirewallInterfaceFilter

[pscustomobject]@{
  Rule = $configuredRule.DisplayName
  Enabled = $configuredRule.Enabled
  Profiles = $configuredRule.Profile
  Protocol = $portFilter.Protocol
  LocalPort = $portFilter.LocalPort
  RemoteAddress = $addressFilter.RemoteAddress
  Interfaces = $interfaceFilter.InterfaceAlias -join ', '
} | Format-List
