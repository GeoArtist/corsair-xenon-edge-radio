param(
    [int]$Port = 47821,
    [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'

$csSource = @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace XeneonAudioBridge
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
    $devs = [XeneonAudioBridge.AudioApi]::GetOutputs()
    $devs | ConvertTo-Json -Depth 4
    exit 0
}

$prefix = "http://127.0.0.1:$Port/"
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($prefix)
$listener.Start()

Write-Host "[Xeneon Audio Bridge] Listening on $prefix (Ctrl+C to stop)"

function Send-JsonResponse {
    param(
        [System.Net.HttpListenerResponse]$Response,
        [int]$StatusCode,
        [object]$Payload
    )
    $Response.StatusCode = $StatusCode
    $Response.Headers["Access-Control-Allow-Origin"] = "*"
    $Response.Headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    $Response.Headers["Access-Control-Allow-Headers"] = "Content-Type"
    $Response.ContentType = "application/json; charset=utf-8"

    $json = $Payload | ConvertTo-Json -Depth 5 -Compress
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    $Response.ContentLength64 = $bytes.Length
    $Response.OutputStream.Write($bytes, 0, $bytes.Length)
    $Response.OutputStream.Close()
}

try {
    while ($listener.IsListening) {
        $ctx = $listener.GetContext()
        $req = $ctx.Request
        $res = $ctx.Response

        try {
            if ($req.HttpMethod -eq "OPTIONS") {
                $res.StatusCode = 204
                $res.Headers["Access-Control-Allow-Origin"] = "*"
                $res.Headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
                $res.Headers["Access-Control-Allow-Headers"] = "Content-Type"
                $res.OutputStream.Close()
                continue
            }

            $path = $req.Url.AbsolutePath.TrimEnd('/')

            if ($req.HttpMethod -eq "GET" -and ($path -eq "/health" -or $path -eq "")) {
                Send-JsonResponse -Response $res -StatusCode 200 -Payload @{ ok = $true; service = "xeneon-audio-bridge" }
                continue
            }

            if ($req.HttpMethod -eq "GET" -and $path -eq "/devices") {
                $devices = @([XeneonAudioBridge.AudioApi]::GetOutputs())
                Send-JsonResponse -Response $res -StatusCode 200 -Payload @{ ok = $true; devices = $devices }
                continue
            }

            if ($req.HttpMethod -eq "POST" -and $path -eq "/volume") {
                $reader = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
                $bodyText = $reader.ReadToEnd()
                $reader.Close()
                $body = $bodyText | ConvertFrom-Json

                $devId = if ($null -ne $body.deviceId) { [string]$body.deviceId } else { "default" }
                [Nullable[int]]$volVal = if ($null -ne $body.volume) { [int]$body.volume } else { $null }
                [Nullable[bool]]$muteVal = if ($null -ne $body.muted) { [bool]$body.muted } else { $null }

                $updated = [XeneonAudioBridge.AudioApi]::SetOutputVolume($devId, $volVal, $muteVal)
                Send-JsonResponse -Response $res -StatusCode 200 -Payload @{ ok = $true; device = $updated }
                continue
            }

            Send-JsonResponse -Response $res -StatusCode 404 -Payload @{ ok = $false; error = "Not found" }
        }
        catch {
            try {
                Send-JsonResponse -Response $res -StatusCode 500 -Payload @{ ok = $false; error = $_.Exception.Message }
            }
            catch {}
        }
    }
}
finally {
    $listener.Stop()
    $listener.Close()
}
