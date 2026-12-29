param([Parameter(Mandatory)][string]$Executable,[Parameter(Mandatory)][string]$Output)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class IconProbe {
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern uint PrivateExtractIcons(string path, int index, int width, int height, out IntPtr icon, out uint id, uint count, uint flags);
    [DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr icon);
}
'@
$path = (Resolve-Path -LiteralPath $Executable).Path
$sheet = [Drawing.Bitmap]::new(540,300)
$graphics = [Drawing.Graphics]::FromImage($sheet)
$graphics.Clear([Drawing.Color]::WhiteSmoke)
$graphics.FillRectangle([Drawing.Brushes]::DimGray,0,150,540,150)
$x = 20
foreach ($size in 16,32,48,256) {
    $handle = [IntPtr]::Zero
    $id = [uint32]0
    if ([IconProbe]::PrivateExtractIcons($path,0,$size,$size,[ref]$handle,[ref]$id,1,0) -ne 1) { throw "No icon at $size" }
    $icon = [Drawing.Icon]::FromHandle($handle)
    try {
        if ($icon.Width -ne $size -or $icon.Height -ne $size) { throw "Bad dimensions at $size" }
        if ($size -eq 256) {
            $graphics.DrawIconUnstretched($icon,[Drawing.Rectangle]::new(262,22,256,256))
        } else {
            foreach ($y in 75,225) {
                $graphics.DrawIconUnstretched($icon,[Drawing.Rectangle]::new($x,$y-$size/2,$size,$size))
                $graphics.DrawString($size.ToString()+' px',[Drawing.SystemFonts]::MessageBoxFont,$(if ($y -gt 150) {[Drawing.Brushes]::White} else {[Drawing.Brushes]::Black}),$x-3,$y+32)
            }
            $x += 74
        }
        Write-Output "Windows icon $size px (resource $id)"
    } finally {
        $icon.Dispose()
        [void][IconProbe]::DestroyIcon($handle)
    }
}
$graphics.Dispose()
$sheet.Save((Join-Path (Get-Location) $Output),[Drawing.Imaging.ImageFormat]::Png)
$sheet.Dispose()
