param(
    [int]$Port = 47821,
    [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'

$csSource = @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace XeneonAudioBridgeV3
{
    public class OutputEndpointInfo
    {
        public string id { get; set; }
        public string name { get; set; }
        public bool isDefault { get; set; }
        public int volume { get; set; }
        public bool muted { get; set; }
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct PropKey
    {
        public Guid fmtid;
        public int pid;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct PropVal
    {
        public ushort vt;
        public ushort r1;
        public ushort r2;
        public ushort r3;
        public IntPtr ptr;
        public IntPtr ptr2;
    }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    internal class EndpointEnumeratorCom { }

    [ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")]
    internal class PolicyConfigCom { }

    [Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IPolicyConfigWin
    {
        int Stub1();
        int Stub2();
        int Stub3();
        int Stub4();
        int Stub5();
        int Stub6();
        int Stub7();
        int Stub8();
        int Stub9();
        int Stub10();
        int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string deviceId, int role);
    }

    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IEndpointEnum
    {
        int ListDevices(int flow, int stateMask, out IEndpointList list);
        int DefaultDevice(int flow, int role, out IEndpoint dev);
        int GetById([MarshalAs(UnmanagedType.LPWStr)] string id, out IEndpoint dev);
    }

    [Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IEndpointList
    {
        int Count(out uint count);
        int Item(uint index, out IEndpoint dev);
    }

    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IEndpoint
    {
        int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
        int OpenProps(int accessMode, out IPropBag props);
        int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    }

    [Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IPropBag
    {
        int PropCount(out uint count);
        int PropAt(uint index, out PropKey key);
        int Read(ref PropKey key, out PropVal val);
    }

    [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IEndpointVol
    {
        int Stub1(IntPtr p);
        int Stub2(IntPtr p);
        int Stub3(out uint c);
        int Stub4(float db, ref Guid ctx);
        int SetScalar(float level, ref Guid ctx);
        int Stub6(out float db);
        int GetScalar(out float level);
        int Stub8(uint ch, float db, ref Guid ctx);
        int Stub9(uint ch, float level, ref Guid ctx);
        int Stub10(uint ch, out float db);
        int Stub11(uint ch, out float level);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool muted, ref Guid ctx);
        int GetMute([MarshalAs(UnmanagedType.Bool)] out bool muted);
    }

    public static class AudioApi
    {
        private static readonly Guid VolIid = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
        private static readonly PropKey FriendlyNameKey = new PropKey
        {
            fmtid = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"),
            pid = 14
        };

        [DllImport("ole32.dll")]
        private static extern int PropVariantClear(ref PropVal pv);

        private static string ReadFriendlyName(IEndpoint dev)
        {
            IPropBag bag = null;
            PropVal val = new PropVal();
            try
            {
                if (dev.OpenProps(0, out bag) != 0 || bag == null) return "Audio Output";
                PropKey key = FriendlyNameKey;
                if (bag.Read(ref key, out val) == 0 && val.vt == 31 && val.ptr != IntPtr.Zero)
                {
                    return Marshal.PtrToStringUni(val.ptr) ?? "Audio Output";
                }
                return "Audio Output";
            }
            finally
            {
                try { PropVariantClear(ref val); } catch { }
                if (bag != null) Marshal.ReleaseComObject(bag);
            }
        }

        private static IEndpointVol OpenVolume(IEndpoint dev)
        {
            Guid iid = VolIid;
            object raw;
            Marshal.ThrowExceptionForHR(dev.Activate(ref iid, 23, IntPtr.Zero, out raw));
            return (IEndpointVol)raw;
        }

        public static List<OutputEndpointInfo> GetOutputs()
        {
            var results = new List<OutputEndpointInfo>();
            var enumerator = (IEndpointEnum)(new EndpointEnumeratorCom());
            string defaultId = null;
            IEndpoint defDev = null;
            IEndpointList list = null;

            try
            {
                if (enumerator.DefaultDevice(0, 1, out defDev) == 0 && defDev != null)
                {
                    defDev.GetId(out defaultId);
                }

                Marshal.ThrowExceptionForHR(enumerator.ListDevices(0, 1, out list));
                uint count;
                Marshal.ThrowExceptionForHR(list.Count(out count));

                for (uint i = 0; i < count; i++)
                {
                    IEndpoint dev = null;
                    IEndpointVol vol = null;
                    try
                    {
                        if (list.Item(i, out dev) != 0 || dev == null) continue;
                        string id;
                        dev.GetId(out id);
                        string name = ReadFriendlyName(dev);
                        vol = OpenVolume(dev);
                        float scalar;
                        bool muted;
                        vol.GetScalar(out scalar);
                        vol.GetMute(out muted);

                        results.Add(new OutputEndpointInfo
                        {
                            id = id,
                            name = name,
                            isDefault = string.Equals(id, defaultId, StringComparison.OrdinalIgnoreCase),
                            volume = (int)Math.Round(Math.Max(0f, Math.Min(1f, scalar)) * 100f),
                            muted = muted
                        });
                    }
                    catch { }
                    finally
                    {
                        if (vol != null) Marshal.ReleaseComObject(vol);
                        if (dev != null) Marshal.ReleaseComObject(dev);
                    }
                }
            }
            finally
            {
                if (list != null) Marshal.ReleaseComObject(list);
                if (defDev != null) Marshal.ReleaseComObject(defDev);
                Marshal.ReleaseComObject(enumerator);
            }

            results.Sort((a, b) =>
            {
                if (a.isDefault != b.isDefault) return a.isDefault ? -1 : 1;
                return string.Compare(a.name, b.name, StringComparison.OrdinalIgnoreCase);
            });
            return results;
        }

        public static OutputEndpointInfo SetDefaultOutput(string deviceId)
        {
            if (string.IsNullOrEmpty(deviceId))
            {
                throw new ArgumentException("deviceId is required");
            }
            var policy = (IPolicyConfigWin)(new PolicyConfigCom());
            try
            {
                // Set for eConsole (0), eMultimedia (1), and eCommunications (2)
                Marshal.ThrowExceptionForHR(policy.SetDefaultEndpoint(deviceId, 0));
                Marshal.ThrowExceptionForHR(policy.SetDefaultEndpoint(deviceId, 1));
                Marshal.ThrowExceptionForHR(policy.SetDefaultEndpoint(deviceId, 2));
            }
            finally
            {
                Marshal.ReleaseComObject(policy);
            }

            var outputs = GetOutputs();
            foreach (var o in outputs)
            {
                if (string.Equals(o.id, deviceId, StringComparison.OrdinalIgnoreCase))
                {
                    return o;
                }
            }
            return outputs.Count > 0 ? outputs[0] : null;
        }

        public static OutputEndpointInfo SetOutputVolume(string deviceId, int? volumePercent, bool? muted)
        {
            var enumerator = (IEndpointEnum)(new EndpointEnumeratorCom());
            IEndpoint dev = null;
            IEndpointVol vol = null;
            try
            {
                if (string.IsNullOrEmpty(deviceId) || deviceId == "default")
                {
                    Marshal.ThrowExceptionForHR(enumerator.DefaultDevice(0, 1, out dev));
                }
                else
                {
                    Marshal.ThrowExceptionForHR(enumerator.GetById(deviceId, out dev));
                }

                string id;
                dev.GetId(out id);
                string name = ReadFriendlyName(dev);
                vol = OpenVolume(dev);
                Guid ctx = Guid.Empty;

                if (volumePercent.HasValue)
                {
                    float scalar = Math.Max(0, Math.Min(100, volumePercent.Value)) / 100f;
                    Marshal.ThrowExceptionForHR(vol.SetScalar(scalar, ref ctx));
                }
                if (muted.HasValue)
                {
                    Marshal.ThrowExceptionForHR(vol.SetMute(muted.Value, ref ctx));
                }

                float curScalar;
                bool curMuted;
                vol.GetScalar(out curScalar);
                vol.GetMute(out curMuted);

                return new OutputEndpointInfo
                {
                    id = id,
                    name = name,
                    isDefault = (string.IsNullOrEmpty(deviceId) || deviceId == "default"),
                    volume = (int)Math.Round(curScalar * 100f),
                    muted = curMuted
                };
            }
            finally
            {
                if (vol != null) Marshal.ReleaseComObject(vol);
                if (dev != null) Marshal.ReleaseComObject(dev);
                Marshal.ReleaseComObject(enumerator);
            }
        }
    }
}
"@

Add-Type -TypeDefinition $csSource -Language CSharp

if ($SelfTest) {
    $devs = [XeneonAudioBridgeV3.AudioApi]::GetOutputs()
    $def = $devs | Where-Object { $_.isDefault } | Select-Object -First 1
    if ($def) {
        # Safe no-op verification: re-apply current default endpoint to confirm IPolicyConfig works
        $null = [XeneonAudioBridgeV3.AudioApi]::SetDefaultOutput($def.id)
    }
    $devs | ConvertTo-Json -Depth 4
    exit 0
}

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
$listener.Start()

Write-Host "[Xeneon Audio Bridge] Listening on http://127.0.0.1:$Port/ (Ctrl+C to stop)"

function Write-HttpJson {
    param(
        [System.Net.Sockets.NetworkStream]$Stream,
        [int]$StatusCode,
        [string]$StatusText,
        [object]$Payload
    )
    $bodyBytes = if ($null -ne $Payload) {
        $json = $Payload | ConvertTo-Json -Depth 5 -Compress
        [System.Text.Encoding]::UTF8.GetBytes($json)
    } else {
        [byte[]]@()
    }

    $headers = @(
        "HTTP/1.1 $StatusCode $StatusText",
        "Access-Control-Allow-Origin: *",
        "Access-Control-Allow-Methods: GET, POST, OPTIONS",
        "Access-Control-Allow-Headers: Content-Type",
        "Cache-Control: no-store",
        "Content-Type: application/json; charset=utf-8",
        "Content-Length: $($bodyBytes.Length)",
        "Connection: close",
        "",
        ""
    ) -join "`r`n"

    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($headers)
    $Stream.Write($headerBytes, 0, $headerBytes.Length)
    if ($bodyBytes.Length -gt 0) {
        $Stream.Write($bodyBytes, 0, $bodyBytes.Length)
    }
    $Stream.Flush()
}

try {
    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $client.ReceiveTimeout = 3000
            $client.SendTimeout = 3000
            $stream = $client.GetStream()
            $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::UTF8, $false, 4096, $true)

            $requestLine = $reader.ReadLine()
            if ([string]::IsNullOrWhiteSpace($requestLine)) { continue }
            $parts = $requestLine.Split(' ')
            $method = $parts[0].ToUpperInvariant()
            $rawUrl = if ($parts.Length -ge 2) { $parts[1] } else { "/" }
            $path = $rawUrl.Split('?')[0].TrimEnd('/')

            $contentLength = 0
            while ($true) {
                $line = $reader.ReadLine()
                if ([string]::IsNullOrEmpty($line)) { break }
                if ($line -match '^Content-Length:\s*(\d+)') {
                    $contentLength = [int]$Matches[1]
                }
            }

            $bodyText = ""
            if ($contentLength -gt 0) {
                $buf = New-Object char[] $contentLength
                $readTotal = 0
                while ($readTotal -lt $contentLength) {
                    $n = $reader.Read($buf, $readTotal, $contentLength - $readTotal)
                    if ($n -le 0) { break }
                    $readTotal += $n
                }
                $bodyText = New-Object string($buf, 0, $readTotal)
            }

            if ($method -eq "OPTIONS") {
                Write-HttpJson -Stream $stream -StatusCode 204 -StatusText "No Content" -Payload $null
                continue
            }

            if ($method -eq "GET" -and ($path -eq "/health" -or $path -eq "")) {
                Write-HttpJson -Stream $stream -StatusCode 200 -StatusText "OK" -Payload @{ ok = $true; service = "xeneon-audio-bridge"; version = "3.0.0" }
                continue
            }

            if ($method -eq "GET" -and $path -eq "/devices") {
                $devices = @([XeneonAudioBridgeV3.AudioApi]::GetOutputs())
                Write-HttpJson -Stream $stream -StatusCode 200 -StatusText "OK" -Payload @{ ok = $true; devices = $devices }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/default-device") {
                $body = $bodyText | ConvertFrom-Json
                $devId = [string]$body.deviceId
                $updated = [XeneonAudioBridgeV3.AudioApi]::SetDefaultOutput($devId)
                $devices = @([XeneonAudioBridgeV3.AudioApi]::GetOutputs())
                Write-HttpJson -Stream $stream -StatusCode 200 -StatusText "OK" -Payload @{ ok = $true; device = $updated; devices = $devices }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/volume") {
                $body = $bodyText | ConvertFrom-Json
                $devId = if ($null -ne $body.deviceId) { [string]$body.deviceId } else { "default" }
                [Nullable[int]]$volVal = if ($null -ne $body.volume) { [int]$body.volume } else { $null }
                [Nullable[bool]]$muteVal = if ($null -ne $body.muted) { [bool]$body.muted } else { $null }

                $updated = [XeneonAudioBridgeV3.AudioApi]::SetOutputVolume($devId, $volVal, $muteVal)
                Write-HttpJson -Stream $stream -StatusCode 200 -StatusText "OK" -Payload @{ ok = $true; device = $updated }
                continue
            }

            Write-HttpJson -Stream $stream -StatusCode 404 -StatusText "Not Found" -Payload @{ ok = $false; error = "Not found" }
        }
        catch {
            try {
                Write-HttpJson -Stream $stream -StatusCode 500 -StatusText "Internal Server Error" -Payload @{ ok = $false; error = $_.Exception.Message }
            }
            catch {}
        }
        finally {
            try { $client.Close() } catch {}
        }
    }
}
finally {
    $listener.Stop()
}
