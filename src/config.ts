import cron from "node-cron";
import path from "node:path";

export type AgentConfig = {
  cronExpr: string;
  timezone: string;
  speedtestBin: string;
  speedtestArgs: string[];
  logFile: string;
  runOnStart: boolean;
  runOnce: boolean;
  timeoutMs: number;
  retryCount: number;
  retryDelayMs: number;
};

const DEFAULT_SPEEDTEST_ARGS = "--accept-license --accept-gdpr --format=json";

export function loadConfig(): AgentConfig {
  const cronExpr = readString("CRON_EXPR", "0 * * * *");
  if (!cron.validate(cronExpr)) {
    throw new Error(`Invalid CRON_EXPR: "${cronExpr}"`);
  }

  const timezone = readString(
    "TZ",
    Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
  );
  if (!isValidTimezone(timezone)) {
    throw new Error(`Invalid TZ: "${timezone}"`);
  }

  const speedtestBin = readString("SPEEDTEST_BIN", "speedtest");
  const speedtestArgs = splitArgs(readString("SPEEDTEST_ARGS", DEFAULT_SPEEDTEST_ARGS));
  if (speedtestArgs.length === 0) {
    throw new Error("SPEEDTEST_ARGS cannot be empty");
  }

  const logFile = path.resolve(process.cwd(), readString("LOG_FILE", "./logs/speedtest.csv"));
  const runOnStart = readBoolean("RUN_ON_START", true);
  const runOnce = readBoolean("RUN_ONCE", false);
  if (runOnce && !runOnStart) {
    throw new Error('RUN_ONCE=true requires RUN_ON_START=true');
  }

  const timeoutMs = readInt("SPEEDTEST_TIMEOUT_MS", 180_000, 10_000);
  const retryCount = readInt("RETRY_COUNT", 1, 0);
  const retryDelayMs = readInt("RETRY_DELAY_MS", 15_000, 0);

  return {
    cronExpr,
    timezone,
    speedtestBin,
    speedtestArgs,
    logFile,
    runOnStart,
    runOnce,
    timeoutMs,
    retryCount,
    retryDelayMs,
  };
}

function readString(key: string, fallback: string): string {
  const value = process.env[key];
  if (value === undefined) return fallback;

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function readBoolean(key: string, fallback: boolean): boolean {
  const value = process.env[key];
  if (value === undefined) return fallback;

  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;

  throw new Error(`Invalid boolean for ${key}: "${value}"`);
}

function readInt(key: string, fallback: number, min: number): number {
  const value = process.env[key];
  if (value === undefined) return fallback;

  const n = Number(value);
  if (!Number.isInteger(n) || n < min) {
    throw new Error(`Invalid integer for ${key}: "${value}" (expected >= ${min})`);
  }
  return n;
}

function isValidTimezone(timezone: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function splitArgs(input: string): string[] {
  const args: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charAt(i);

    if (quote !== null) {
      if (ch === "\\") {
        const next = input.charAt(i + 1);
        if (next === quote || next === "\\") {
          current += next;
          i += 1;
          continue;
        }
      }
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }

    if (/\s/.test(ch)) {
      if (current.length > 0) {
        args.push(current);
        current = "";
      }
      continue;
    }

    current += ch;
  }

  if (quote !== null) {
    throw new Error(`Invalid SPEEDTEST_ARGS: unclosed quote (${quote})`);
  }

  if (current.length > 0) {
    args.push(current);
  }

  return args;
}
