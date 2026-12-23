# Clipboard pictures for the editor panels (Blender, Unity, Unreal). Their UI toolkits can only read text from the
# clipboard, so the panels run this with Windows PowerShell (ships with Windows; nothing to install):
#   powershell -NoProfile -STA -ExecutionPolicy Bypass -File clipboard-image.ps1 <verb> ...
#   get <dest.png>            the clipboard's picture saved as PNG -> "IMAGE<tab>path"; copied files -> one
#                             "FILE<tab>path" line each; neither -> "NONE"
#   set <picture>             puts the picture file on the clipboard -> "OK"
#   shrink <src> <dest> [max] longest side at most max px (default 1024); .jpg dest = JPEG 90, else PNG -> "OK<tab>w<tab>h"
# Errors: "ERROR<tab>message" and exit code 1. Output is UTF-8.
param([string]$verb = '', [string]$a = '', [string]$b = '', [int]$max = 1024)
$ErrorActionPreference = 'Stop'
try {
	[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
	Add-Type -AssemblyName System.Windows.Forms
	Add-Type -AssemblyName System.Drawing
	switch ($verb) {
		'get' {
			if ([System.Windows.Forms.Clipboard]::ContainsImage()) {
				$img = [System.Windows.Forms.Clipboard]::GetImage()
				$img.Save($a, [System.Drawing.Imaging.ImageFormat]::Png)
				$img.Dispose()
				"IMAGE`t$a"
			} elseif ([System.Windows.Forms.Clipboard]::ContainsFileDropList()) {
				foreach ($f in [System.Windows.Forms.Clipboard]::GetFileDropList()) { "FILE`t$f" }
			} else { 'NONE' }
		}
		'set' {
			$bytes = [System.IO.File]::ReadAllBytes($a)   # from memory, so the file is not left locked
			$ms = New-Object System.IO.MemoryStream(, $bytes)
			$img = [System.Drawing.Image]::FromStream($ms)
			[System.Windows.Forms.Clipboard]::SetImage($img)
			$img.Dispose(); $ms.Dispose()
			'OK'
		}
		'shrink' {
			$bytes = [System.IO.File]::ReadAllBytes($a)
			$ms = New-Object System.IO.MemoryStream(, $bytes)
			$img = [System.Drawing.Image]::FromStream($ms)
			$k = [Math]::Min(1.0, $max / [Math]::Max($img.Width, $img.Height))
			$w = [Math]::Max(1, [int][Math]::Round($img.Width * $k)); $h = [Math]::Max(1, [int][Math]::Round($img.Height * $k))
			$out = New-Object System.Drawing.Bitmap($w, $h)
			$g = [System.Drawing.Graphics]::FromImage($out)
			$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
			if ($b -match '\.jpe?g$') { $g.Clear([System.Drawing.Color]::White) }
			$g.DrawImage($img, 0, 0, $w, $h)
			$g.Dispose(); $img.Dispose(); $ms.Dispose()
			if ($b -match '\.jpe?g$') {
				$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
				$p = New-Object System.Drawing.Imaging.EncoderParameters(1)
				$p.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]90)
				$out.Save($b, $codec, $p)
			} else { $out.Save($b, [System.Drawing.Imaging.ImageFormat]::Png) }
			$out.Dispose()
			"OK`t$w`t$h"
		}
		default { throw "unknown verb '$verb' (get, set, shrink)" }
	}
} catch {
	"ERROR`t$($_.Exception.Message)"
	exit 1
}
