import { execFile } from 'child_process';
import { promisify } from 'util';
import { DiskInfo, PartitionInfo } from './types';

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

export async function listWindowsDisks(): Promise<DiskInfo[]> {
  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$disks = Get-Disk | Sort-Object Number
$result = @()
foreach ($d in $disks) {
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
    partitions        = $parts
  }
}
$result | ConvertTo-Json -Depth 5 -Compress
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

      return {
        number: Number(d.number ?? 0),
        devicePath: String(d.devicePath ?? `\\\\.\\PhysicalDrive${d.number}`),
        friendlyName: String(d.friendlyName ?? `Disk ${d.number}`),
        sizeBytes: Number(d.sizeBytes ?? 0),
        busType: String(d.busType ?? 'Unknown'),
        partitionStyle: String(d.partitionStyle ?? 'Unknown'),
        operationalStatus: String(d.operationalStatus ?? 'Online'),
        isSystem: Boolean(d.isSystem),
        partitions,
      };
    });
  } catch (err) {
    console.error('Failed to enumerate Windows disks:', err);
    return [];
  }
}
