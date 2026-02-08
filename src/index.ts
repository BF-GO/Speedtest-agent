import "dotenv/config";
import cron from "node-cron";
import { appendCsvRow, ensureCsvHeader, type CsvCell } from "./csv.js";
import { loadConfig, type AgentConfig } from "./config.js";
import { formatMbps, runSpeedtest } from "./speedtest.js";

type Trigger = "startup" | "cron" | "manual";

let isRunning = false;
let isShuttingDown = false;
let activeRunPromise: Promise<boolean> | null = null;
let runSequence = 0;

function nowIso(): string {
  return new Date().toISOString();
}

function formatError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function numberOrEmpty(value: number | null): CsvCell {
  return value === null ? "" : value;
}

function toFixedOrEmpty(value: number | null, digits: number): CsvCell {
  return value === null ? "" : value.toFixed(digits);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runSpeedtestJob(config: AgentConfig, trigger: Trigger): Promise<boolean> {
  const startedAt = nowIso();

  if (isRunning) {
    console.warn(`[${startedAt}] skip (${trigger}): previous run still active`);
    return false;
  }

  isRunning = true;
  const runId = ++runSequence;
  const maxAttempts = config.retryCount + 1;
  const runStartedMs = Date.now();
  let lastError = "";

  console.log(
    `[${startedAt}] run #${runId} started (${trigger}), attempts=${maxAttempts}`
  );

  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const result = await runSpeedtest({
          bin: config.speedtestBin,
          args: config.speedtestArgs,
          timeoutMs: config.timeoutMs,
        });

        if (result.stderr.trim().length > 0) {
          console.warn(`[${nowIso()}] run #${runId} stderr: ${result.stderr.trim()}`);
        }

        await appendCsvRow(config.logFile, [
          startedAt,
          "ok",
          trigger,
          attempt,
          result.durationMs,
          result.parsed.isp,
          result.parsed.externalIp,
          result.parsed.serverId,
          result.parsed.serverName,
          result.parsed.serverLocation,
          result.parsed.serverCountry,
          numberOrEmpty(result.parsed.pingMs),
          numberOrEmpty(result.parsed.jitterMs),
          numberOrEmpty(result.parsed.downloadBytesPerSec),
          numberOrEmpty(result.parsed.uploadBytesPerSec),
          toFixedOrEmpty(result.parsed.downloadMbps, 2),
          toFixedOrEmpty(result.parsed.uploadMbps, 2),
          numberOrEmpty(result.parsed.packetLoss),
          result.parsed.resultUrl,
          "",
        ]);

        console.log(
          `[${nowIso()}] run #${runId} OK attempt ${attempt}/${maxAttempts} ` +
            `down=${formatMbps(result.parsed.downloadMbps)} Mbps ` +
            `up=${formatMbps(result.parsed.uploadMbps)} Mbps ` +
            `ping=${result.parsed.pingMs ?? "n/a"} ms`
        );
        return true;
      } catch (error) {
        lastError = formatError(error);
        console.error(
          `[${nowIso()}] run #${runId} attempt ${attempt}/${maxAttempts} failed: ${lastError}`
        );

        if (attempt < maxAttempts) {
          await sleep(config.retryDelayMs);
        }
      }
    }

    const totalDurationMs = Date.now() - runStartedMs;
    await appendCsvRow(config.logFile, [
      startedAt,
      "error",
      trigger,
      maxAttempts,
      totalDurationMs,
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      lastError,
    ]);

    console.error(
      `[${nowIso()}] run #${runId} FAIL after ${maxAttempts} attempts: ${lastError}`
    );
    return false;
  } finally {
    isRunning = false;
  }
}

function quoteArg(arg: string): string {
  if (!/[\s"\\]/.test(arg)) {
    return arg;
  }
  return `"${arg.replace(/(["\\])/g, "\\$1")}"`;
}

function buildCommandString(config: AgentConfig): string {
  return [config.speedtestBin, ...config.speedtestArgs].map(quoteArg).join(" ");
}

function setupShutdownHandlers(task: ReturnType<typeof cron.schedule>): void {
  const onSignal = (signal: NodeJS.Signals): void => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    console.log(`[${nowIso()}] received ${signal}, stopping scheduler`);
    task.stop();

    const active = activeRunPromise;
    if (!active) {
      console.log(`[${nowIso()}] shutdown complete`);
      process.exit(0);
      return;
    }

    console.log(`[${nowIso()}] waiting for active run to finish...`);
    void active.finally(() => {
      console.log(`[${nowIso()}] shutdown complete`);
      process.exit(0);
    });
  };

  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);
}

function triggerRun(config: AgentConfig, trigger: Trigger): void {
  if (isRunning) {
    console.warn(`[${nowIso()}] skip (${trigger}): previous run still active`);
    return;
  }

  const runPromise = runSpeedtestJob(config, trigger);

  activeRunPromise = runPromise;
  void runPromise.finally(() => {
    if (activeRunPromise === runPromise) {
      activeRunPromise = null;
    }
  });
}

async function main(): Promise<void> {
  const config = loadConfig();
  await ensureCsvHeader(config.logFile);

  console.log(`Scheduler config: "${config.cronExpr}" TZ=${config.timezone}`);
  console.log(`Log file: ${config.logFile}`);
  console.log(`Speedtest command: ${buildCommandString(config)}`);

  if (config.runOnce) {
    const ok = await runSpeedtestJob(config, "manual");
    process.exitCode = ok ? 0 : 1;
    return;
  }

  const task = cron.schedule(
    config.cronExpr,
    () => {
      triggerRun(config, "cron");
    },
    { timezone: config.timezone }
  );

  setupShutdownHandlers(task);
  console.log("Scheduler started");

  if (config.runOnStart) {
    triggerRun(config, "startup");
  }
}

main().catch((error) => {
  console.error(`[${nowIso()}] fatal: ${formatError(error)}`);
  process.exit(1);
});
