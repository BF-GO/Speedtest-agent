import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

type SpeedtestJson = {
  ping?: {
    latency?: number;
    jitter?: number;
  };
  download?: {
    bandwidth?: number;
  };
  upload?: {
    bandwidth?: number;
  };
  packetLoss?: number;
  result?: {
    url?: string;
  };
  isp?: string;
  interface?: {
    externalIp?: string;
  };
  server?: {
    id?: string | number;
    name?: string;
    location?: string;
    country?: string;
  };
};

export type SpeedtestRunOptions = {
  bin: string;
  args: string[];
  timeoutMs: number;
};

export type ParsedSpeedtest = {
  isp: string;
  externalIp: string;
  serverId: string;
  serverName: string;
  serverLocation: string;
  serverCountry: string;
  pingMs: number | null;
  jitterMs: number | null;
  downloadBytesPerSec: number | null;
  uploadBytesPerSec: number | null;
  downloadMbps: number | null;
  uploadMbps: number | null;
  packetLoss: number | null;
  resultUrl: string;
};

export type SpeedtestRunResult = {
  parsed: ParsedSpeedtest;
  durationMs: number;
  stderr: string;
};

export async function runSpeedtest(options: SpeedtestRunOptions): Promise<SpeedtestRunResult> {
  const started = Date.now();
  const { stdout, stderr } = await execFileAsync(options.bin, options.args, {
    timeout: options.timeoutMs,
    maxBuffer: 10 * 1024 * 1024,
    windowsHide: true,
  });
  const durationMs = Date.now() - started;

  const stdoutText = normalizeOutput(stdout);
  if (!stdoutText.trim()) {
    throw new Error("Speedtest returned empty stdout");
  }

  const parsedJson = parseSpeedtestJson(stdoutText);
  return {
    parsed: normalizeSpeedtest(parsedJson),
    durationMs,
    stderr: normalizeOutput(stderr),
  };
}

export function formatMbps(value: number | null): string {
  if (value === null) return "n/a";
  return value.toFixed(2);
}

function parseSpeedtestJson(stdout: string): SpeedtestJson {
  try {
    return JSON.parse(stdout) as SpeedtestJson;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Speedtest stdout is not valid JSON: ${message}`);
  }
}

function normalizeSpeedtest(input: SpeedtestJson): ParsedSpeedtest {
  const downloadBytesPerSec = toFiniteNumber(input.download?.bandwidth);
  const uploadBytesPerSec = toFiniteNumber(input.upload?.bandwidth);

  return {
    isp: toSafeString(input.isp),
    externalIp: toSafeString(input.interface?.externalIp),
    serverId: toSafeString(input.server?.id),
    serverName: toSafeString(input.server?.name),
    serverLocation: toSafeString(input.server?.location),
    serverCountry: toSafeString(input.server?.country),
    pingMs: toFiniteNumber(input.ping?.latency),
    jitterMs: toFiniteNumber(input.ping?.jitter),
    downloadBytesPerSec,
    uploadBytesPerSec,
    downloadMbps: bytesPerSecToMbps(downloadBytesPerSec),
    uploadMbps: bytesPerSecToMbps(uploadBytesPerSec),
    packetLoss: toFiniteNumber(input.packetLoss),
    resultUrl: toSafeString(input.result?.url),
  };
}

function toFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function bytesPerSecToMbps(value: number | null): number | null {
  if (value === null) return null;
  return (value * 8) / 1_000_000;
}

function toSafeString(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

function normalizeOutput(value: string | Buffer): string {
  return Buffer.isBuffer(value) ? value.toString("utf8") : value;
}

