Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class NativeCredential {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL {
    public UInt32 Flags; public UInt32 Type; public IntPtr TargetName;
    public IntPtr Comment; public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public UInt32 CredentialBlobSize; public IntPtr CredentialBlob;
    public UInt32 Persist; public UInt32 AttributeCount; public IntPtr Attributes;
    public IntPtr TargetAlias; public IntPtr UserName;
  }
  [DllImport("advapi32.dll", EntryPoint="CredReadW", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern bool CredRead(string target, uint type, int flags, out IntPtr credentialPtr);
  [DllImport("advapi32.dll", SetLastError=true)]
  public static extern void CredFree(IntPtr buffer);
}
"@

$credentialPtr = [IntPtr]::Zero
if (-not [NativeCredential]::CredRead("Supabase CLI:supabase", 1, 0, [ref]$credentialPtr)) {
  throw "No encontramos la sesión de Supabase CLI. Ejecuta npx supabase login."
}
try {
  $credential = [Runtime.InteropServices.Marshal]::PtrToStructure(
    $credentialPtr,
    [type][NativeCredential+CREDENTIAL]
  )
  $bytes = New-Object byte[] $credential.CredentialBlobSize
  [Runtime.InteropServices.Marshal]::Copy($credential.CredentialBlob, $bytes, 0, $bytes.Length)
  $utf8 = [Text.Encoding]::UTF8.GetString($bytes).Trim([char]0)
  $unicode = [Text.Encoding]::Unicode.GetString($bytes).Trim([char]0)
  $token = @($utf8, $unicode) | Where-Object { $_ -match '^sbp_' } | Select-Object -First 1
  if (-not $token) { throw "La credencial de Supabase CLI no tiene un formato reconocido." }

  $headers = @{ Authorization = "Bearer $token"; "Content-Type" = "application/json" }
  $body = @{
    passkey_enabled = $true
    webauthn_rp_display_name = "Cuentas y Cuentas"
    webauthn_rp_id = "pablitopensante.github.io"
    webauthn_rp_origins = "https://pablitopensante.github.io"
  } | ConvertTo-Json
  $null = Invoke-RestMethod -Method Patch `
    -Uri "https://api.supabase.com/v1/projects/vskrxgukqksyidrfuieg/config/auth" `
    -Headers $headers -Body $body
  $config = Invoke-RestMethod -Method Get `
    -Uri "https://api.supabase.com/v1/projects/vskrxgukqksyidrfuieg/config/auth" `
    -Headers $headers
  [pscustomobject]@{
    passkey_enabled = $config.passkey_enabled
    relying_party = $config.webauthn_rp_id
    origins = $config.webauthn_rp_origins
  } | ConvertTo-Json
} finally {
  if ($credentialPtr -ne [IntPtr]::Zero) { [NativeCredential]::CredFree($credentialPtr) }
}
