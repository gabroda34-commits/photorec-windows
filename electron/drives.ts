import { execFile } from 'child_process';
import { promisify } from 'util';
import { DiskHealthInfo, DiskInfo, PartitionInfo } from './types';

const execFileAsync = promisify(execFile);

export async function isRunningAsAdmin(): Promise<boolean> {
  if (process.platform !== 'win32') return process.getuid?.() === 0;
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)',
      ],
      { timeout: 5000 }
    );
    return stdout.trim().toLowerCase() === 'true';
  } catch {
    return false;
  }
}

export async function getDriveFreeSpace(targetPath: string): Promise<number | null> {
  if (!targetPath || process.platform !== 'win32') return null;
  const drive = targetPath.slice(0, 1).toUpperCase();
  if (!/^[A-Z]$/.test(drive)) return null;
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `(Get-Volume -DriveLetter '${drive}' -ErrorAction SilentlyContinue).SizeRemaining`,
      ],
      { timeout: 5000 }
    );
    const val = Number(stdout.trim());
    return Number.isFinite(val) && val >= 0 ? val : null;
  } catch {
    return null;
  }
}

export async function listWindowsDisks(): Promise<DiskInfo[]> {
  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$disks = Get-Disk | Sort-Object Number
$physMap = @{}
foreach ($pd in (Get-PhysicalDisk)) {
  if ($pd.DeviceId -ne $null) { $physMap["$($pd.DeviceId)"] = $pd }
}
$result = @()
foreach ($d in $disks) {
  $pd = $physMap["$($d.Number)"]
  $rel = $null
  if ($pd) {
    $rel = $pd | Get-StorageReliabilityCounter
  }
  $parts = @()
  $diskParts = Get-Partition -DiskNumber $d.Number | Sort-Object PartitionNumber
  foreach ($p in $diskParts) {
    $vol = $null
    if ($p.DriveLetter) {
      $vol = Get-Volume -DriveLetter $p.DriveLetter
    }
    $parts += [PSCustomObject]@{
      partitionNumber = [int]$p.PartitionNumber
      driveLetter     = if ($p.DriveLetter) { "$($p.DriveLetter):" } else { $null }
      fileSystem      = if ($vol) { [string]$vol.FileSystem } else { $null }
      label           = if ($vol -and $vol.FileSystemLabel) { [string]$vol.FileSystemLabel } else { $null }
      sizeBytes       = [int64]$p.Size
      freeBytes       = if ($vol) { [int64]$vol.SizeRemaining } else { $null }
      offsetBytes     = [int64]$p.Offset
      type            = [string]$p.Type
    }
  }
  $result += [PSCustomObject]@{
    number            = [int]$d.Number
    devicePath        = "\\\\.\\PhysicalDrive$($d.Number)"
    friendlyName      = [string]$d.FriendlyName
    sizeBytes         = [int64]$d.Size
    busType           = [string]$d.BusType
    partitionStyle    = [string]$d.PartitionStyle
    operationalStatus = [string]$d.OperationalStatus
    isSystem          = [bool]$d.IsSystem
    health            = [PSCustomObject]@{
      healthStatus          = if ($pd -and $pd.HealthStatus) { [string]$pd.HealthStatus } elseif ($d.HealthStatus) { [string]$d.HealthStatus } else { 'Unknown' }
      mediaType             = if ($pd -and $pd.MediaType) { [string]$pd.MediaType } else { 'Unspecified' }
      temperatureC          = if ($rel -and $rel.Temperature -ne $null) { [int]$rel.Temperature } else { $null }
      wearPercent           = if ($rel -and $rel.Wear -ne $null) { [int]$rel.Wear } else { $null }
      readErrorsTotal       = if ($rel -and $rel.ReadErrorsTotal -ne $null) { [int64]$rel.ReadErrorsTotal } else { $null }
      readErrorsUncorrected = if ($rel -and $rel.ReadErrorsUncorrected -ne $null) { [int64]$rel.ReadErrorsUncorrected } else { $null }
    }
    partitions        = $parts
  }
}
$result | ConvertTo-Json -Depth 6 -Compress
`;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      { timeout: 15000, maxBuffer: 5 * 1024 * 1024 }
    );

    const trimmed = stdout.trim();
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed) ? parsed : [parsed];

    return list.map((d: Record<string, unknown>): DiskInfo => {
      const rawParts = d.partitions;
      const partsArr = Array.isArray(rawParts)
        ? rawParts
        : rawParts
        ? [rawParts]
        : [];
      const partitions: PartitionInfo[] = partsArr.map((p: Record<string, unknown>) => ({
        partitionNumber: Number(p.partitionNumber ?? 0),
        driveLetter: p.driveLetter ? String(p.driveLetter) : null,
        fileSystem: p.fileSystem ? String(p.fileSystem) : null,
        label: p.label ? String(p.label) : null,
        sizeBytes: Number(p.sizeBytes ?? 0),
        freeBytes: p.freeBytes !== null && p.freeBytes !== undefined ? Number(p.freeBytes) : null,
        offsetBytes: Number(p.offsetBytes ?? 0),
        type: String(p.type ?? 'Unknown'),
      }));

      const rawH = (d.health ?? {}) as Record<string, unknown>;
      const health: DiskHealthInfo = {
        healthStatus: String(rawH.healthStatus ?? 'Unknown'),
        mediaType: String(rawH.mediaType ?? 'Unspecified'),
        temperatureC:
          rawH.temperatureC !== null && rawH.temperatureC !== undefined
            ? Number(rawH.temperatureC)
            : null,
        wearPercent:
          rawH.wearPercent !== null && rawH.wearPercent !== undefined
            ? Number(rawH.wearPercent)
            : null,
        readErrorsTotal:
          rawH.readErrorsTotal !== null && rawH.readErrorsTotal !== undefined
            ? Number(rawH.readErrorsTotal)
            : null,
        readErrorsUncorrected:
          rawH.readErrorsUncorrected !== null && rawH.readErrorsUncorrected !== undefined
            ? Number(rawH.readErrorsUncorrected)
            : null,
      };

      return {
        number: Number(d.number ?? 0),
        devicePath: String(d.devicePath ?? `\\\\.\\PhysicalDrive${d.number}`),
        friendlyName: String(d.friendlyName ?? `Disk ${d.number}`),
        sizeBytes: Number(d.sizeBytes ?? 0),
        busType: String(d.busType ?? 'Unknown'),
        partitionStyle: String(d.partitionStyle ?? 'Unknown'),
        operationalStatus: String(d.operationalStatus ?? 'Online'),
        isSystem: Boolean(d.isSystem),
        health,
        partitions,
      };
    });
  } catch (err) {
    console.error('Failed to enumerate Windows disks:', err);
    return [];
  }
}
