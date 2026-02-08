# Speedtest Agent (Node.js + TypeScript)

Local no-GUI agent: runs official Ookla CLI on a cron schedule, parses JSON, and appends results to CSV.

## Requirements

- Node.js 18+ (recommended LTS)
- Official Ookla Speedtest CLI in PATH (or set `SPEEDTEST_BIN`)

## Improvements over a minimal version

- Strict `.env` validation (cron, timezone, booleans, integers).
- Overlap protection: skip a new run if a previous one is still active.
- Retry on failure (`RETRY_COUNT`, `RETRY_DELAY_MS`).
- Execution timeout (`SPEEDTEST_TIMEOUT_MS`).
- Graceful shutdown on `SIGINT`/`SIGTERM` (waits for active run).
- Extended CSV fields (ISP, external IP, server details, ping/jitter, raw and Mbps speeds).

## 1) Install project dependencies

```bash
npm install
```

## 2) Install Ookla Speedtest CLI

### Ubuntu / Debian

```bash
curl -s https://packagecloud.io/install/repositories/ookla/speedtest-cli/script.deb.sh | sudo bash
sudo apt-get install speedtest
speedtest --version
```

### Windows

Install Ookla CLI with your preferred method (official installer or package manager), then verify:

```powershell
speedtest --version
```

If the binary is not in `PATH`, set full path in `SPEEDTEST_BIN`.

## 3) Configure environment

```bash
cp .env.example .env
```

PowerShell alternative:

```powershell
Copy-Item .env.example .env
```

Key variables:

- `CRON_EXPR=0 * * * *` - every hour at minute `00`
- `TZ=Europe/Helsinki` - scheduler timezone
- `SPEEDTEST_ARGS=--accept-license --accept-gdpr --format=json`
- `LOG_FILE=./logs/speedtest.csv`
- `RUN_ON_START=true` - run immediately on startup
- `RUN_ONCE=false` - run one time and exit (useful for smoke test)
- `RETRY_COUNT=1` - one extra attempt (total two attempts)

## 4) Run

Development:

```bash
npm run dev
```

Production:

```bash
npm run build
npm run start
```

## CSV format

CSV header:

```text
timestamp,status,trigger,attempt,duration_ms,isp,external_ip,server_id,server_name,server_location,server_country,ping_ms,jitter_ms,download_bytes_per_sec,upload_bytes_per_sec,download_mbps,upload_mbps,packet_loss,result_url,error
```

`status=ok` for successful run, `status=error` for final failure after all retries.

## Note

- Ookla CLI has licensing limitations (personal, non-commercial use).
- This project uses official CLI for better runtime reliability.

## Repository checklist

- Use `.env.example` as template; keep real `.env` private.
- Do not commit `node_modules`, `dist`, or `logs` (`.gitignore` already configured).
- Verify setup with:

```bash
npm run typecheck
npm run build
```

## License

ISC. See `LICENSE`.
