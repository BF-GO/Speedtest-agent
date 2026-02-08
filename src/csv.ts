import fs from "node:fs/promises";
import path from "node:path";

export type CsvCell = string | number | boolean | null | undefined;

export const CSV_COLUMNS = [
  "timestamp",
  "status",
  "trigger",
  "attempt",
  "duration_ms",
  "isp",
  "external_ip",
  "server_id",
  "server_name",
  "server_location",
  "server_country",
  "ping_ms",
  "jitter_ms",
  "download_bytes_per_sec",
  "upload_bytes_per_sec",
  "download_mbps",
  "upload_mbps",
  "packet_loss",
  "result_url",
  "error",
] as const;

export async function ensureCsvHeader(filePath: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });

  try {
    await fs.access(filePath);
  } catch {
    const header = CSV_COLUMNS.join(",") + "\n";
    await fs.writeFile(filePath, header, "utf8");
  }
}

export async function appendCsvRow(filePath: string, row: CsvCell[]): Promise<void> {
  await ensureCsvHeader(filePath);
  const line = row.map(csvEscape).join(",") + "\n";
  await fs.appendFile(filePath, line, "utf8");
}

function csvEscape(value: CsvCell): string {
  if (value === null || value === undefined) return "";

  const s = String(value);
  if (s.includes('"') || s.includes(",") || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }

  return s;
}

