# Pre-benchmark check: is the machine quiet enough for a baseline?
# Prints a JSON verdict and saves it next to the results; fixes nothing.
# Usage: powershell -File tools\bench-preflight.ps1 [-Out results\preflight.json] [-AllowPid 1234,5678]
param([string]$Out = "", [int[]]$AllowPid = @())

$issues = @()

# 1. Downloads and other heavy disk jobs (they ruined earlier numbers)
$dl = Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(curl|wget|aria2c|hf|huggingface-cli|git-lfs)\.exe$' -and $AllowPid -notcontains $_.ProcessId }
if ($dl) { $issues += "downloads running: $($dl.Count)" }

# 2. Other GPU tenants (one GPU job at a time)
# (On Windows nvidia-smi lists every desktop app with no memory figure, so match model servers by name.)
$tenants = @(Get-CimInstance Win32_Process | Where-Object {
  ($_.Name -match '^(llama-server|llama-cli|strata.*|ollama.*|lms|vllm|koboldcpp.*)\.exe$' -or
   $_.CommandLine -match 'ComfyUI\\main\.py|comfyui.*--listen') -and $AllowPid -notcontains $_.ProcessId })
if ($tenants.Count -gt 0) { $issues += "other model servers: " + (($tenants | ForEach-Object { "$($_.ProcessId) $($_.Name)" }) -join ', ') }
$gpu = (& nvidia-smi --query-gpu=name,memory.used,memory.total,utilization.gpu,temperature.gpu --format=csv,noheader,nounits) -split ',\s*'

# 3. Visible or leftover Chrome (cost 30-50% decode speed before)
$chrome = @(Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -notmatch '--type=' -and $_.CommandLine -notmatch '--headless' })
if ($chrome.Count -gt 0) { $issues += "Chrome browser processes open: $($chrome.Count)" }

# 4. CPU and disk idle (sampled for 5 s)
$cpu = (Get-Counter '\Processor(_Total)\% Processor Time' -SampleInterval 1 -MaxSamples 5).CounterSamples | Measure-Object CookedValue -Average
$disk = (Get-Counter '\PhysicalDisk(_Total)\Disk Bytes/sec' -SampleInterval 1 -MaxSamples 5).CounterSamples | Measure-Object CookedValue -Average
if ($cpu.Average -gt 10) { $issues += ("CPU busy: {0:N0}%" -f $cpu.Average) }
if ($disk.Average -gt 20MB) { $issues += ("disk busy: {0:N0} MB/s" -f ($disk.Average / 1MB)) }

$os = Get-CimInstance Win32_OperatingSystem
$r = [ordered]@{
  time      = (Get-Date).ToString('s')
  clean     = ($issues.Count -eq 0)
  issues    = $issues
  gpu       = $gpu[0]; vram_used_mb = [int]$gpu[1]; vram_total_mb = [int]$gpu[2]; gpu_util = [int]$gpu[3]; gpu_temp_c = [int]$gpu[4]
  cpu_avg_pct  = [math]::Round($cpu.Average, 1)
  disk_avg_mbs = [math]::Round($disk.Average / 1MB, 1)
  ram_free_gb  = [math]::Round($os.FreePhysicalMemory / 1MB, 1)
  driver    = (& nvidia-smi --query-gpu=driver_version --format=csv,noheader)
}
$json = $r | ConvertTo-Json -Depth 3
if ($Out) { $json | Out-File -Encoding utf8 $Out }
$json
