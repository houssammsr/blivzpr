# CSV Import Worker — Quick Start

Runs on **Cloudflare Workers** with native R2 access. Zero cold starts.

---

## Prerequisites

- **Node.js 18+** and **pnpm**
- **Cloudflare** account with Workers and R2 enabled
- **Upstash** account (QStash + Redis)
- **PostgreSQL** database (Neon — same DB as the main app)

---

## 1. Install

```bash
cd csv-import-worker
pnpm install
```

---

## 2. Cloudflare Setup

### Login

```bash
npx wrangler login
```

### R2 Bucket

Make sure the `csv-importer` R2 bucket exists (shared with the main app):

```bash
npx wrangler r2 bucket list
```

If it doesn't exist:

```bash
npx wrangler r2 bucket create csv-importer
```

### Set Secrets

```bash
npx wrangler secret put DATABASE_URL
npx wrangler secret put QSTASH_CURRENT_SIGNING_KEY
npx wrangler secret put QSTASH_NEXT_SIGNING_KEY
npx wrangler secret put UPSTASH_REDIS_REST_URL
npx wrangler secret put UPSTASH_REDIS_REST_TOKEN
```

Each command prompts you to paste the value. Values needed:

| Secret | Source |
|--------|--------|
| `DATABASE_URL` | Neon connection string (`postgresql://...?sslmode=require`) |
| `QSTASH_CURRENT_SIGNING_KEY` | Upstash Console → QStash → Signing Keys |
| `QSTASH_NEXT_SIGNING_KEY` | Upstash Console → QStash → Signing Keys |
| `UPSTASH_REDIS_REST_URL` | Upstash Console → Redis → REST API |
| `UPSTASH_REDIS_REST_TOKEN` | Upstash Console → Redis → REST API |

---

## 3. Deploy

```bash
npx wrangler deploy
```

Your worker URL will be: `https://csv-import-worker.<your-subdomain>.workers.dev`

### Set the worker URL in the main app

In the main Next.js app's `.env`:

```env
QSTASH_WORKER_URL=https://csv-import-worker.<your-subdomain>.workers.dev/qstash/import
```

---

## 4. Local Development

```bash
npx wrangler dev
```

This starts a local dev server. For end-to-end testing with QStash, expose it via ngrok:

```bash
ngrok http 8787
```

Then set `QSTASH_WORKER_URL` in the main app to the ngrok URL + `/qstash/import`.

---

## Verify

```bash
curl https://csv-import-worker.<your-subdomain>.workers.dev/health
```

Expected: `{"status":"ok","timestamp":"...","service":"csv-import-worker"}`

---

## Logs

Stream live logs from the deployed worker:

```bash
npx wrangler tail --format pretty
```

---

## Configuration

All config is in `wrangler.toml`:

| Setting | Description |
|---------|-------------|
| `CSV_BUCKET` binding | R2 bucket for CSV files (`csv-importer`) |
| `DELETE_R2_AFTER_IMPORT` | Set to `"true"` to delete CSV from R2 after import |

For the paid plan, you can add CPU limits for large files:

```toml
[limits]
cpu_ms = 300_000  # 5 minutes (network wait doesn't count)
```
