<p align="center">
  <h1 align="center">Customizable Open-source alternative to Clay</h1>
  <p align="center">blivz is an open-source, customizable tool for GTM. Designed for modern GTM engineers, RevOps teams, and builders already using Claude Code for workflow automation. blivz enables you to Run it locally and use Claude Code to fully customize and shape it to your stack and GTM motion.</p>
</p>

<p align="center">
  <a href="https://github.com/houssammsr/blivz/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue.svg" alt="License"></a>
  <a href="https://github.com/houssammsr/blivz/stargazers"><img src="https://img.shields.io/github/stars/houssammsr/blivz" alt="Stars"></a>
  <a href="https://github.com/houssammsr/blivz/network/members"><img src="https://img.shields.io/github/forks/houssammsr/blivz" alt="Forks"></a>
  <a href="https://github.com/houssammsr/blivz/issues"><img src="https://img.shields.io/github/issues/houssammsr/blivz" alt="Issues"></a>
</p>

---

blivz is an open-source, customizable tool for GTM. Designed for modern GTM engineers, RevOps teams, and builders already using Claude Code for workflow automation. blivz enables you to Run it locally and use Claude Code to fully customize and shape it to your stack and GTM motion.

## Demo

[![Demo Video](https://cdn.loom.com/sessions/thumbnails/a9a9300901de4e1098091240d9d1f575-with-play.gif)](https://www.loom.com/share/a9a9300901de4e1098091240d9d1f575)

## Features

- **CSV Import** — Drag-and-drop CSV uploads with automatic column detection
- **AI Enrichment Agents** — Multi-agent system (Raven, Eagle, Hawk, Falcon) for intelligent data research and extraction
- **Integration Registry** — Plug-and-play architecture for data providers (Prospeo, ZeroBounce, Google Slides, and more)
- **Formula Columns** — Spreadsheet-style formulas powered by HyperFormula
- **HTTP API Columns** — Call any REST API and map responses to columns
- **Conditional Logic** — Run enrichments only when conditions match
- **Real-time Updates** — WebSocket-powered live progress tracking
- **BYOK (Bring Your Own Keys)** — Use your own API keys for providers
- **AI Text Generation** — Generate personalized content from your data using templates
- **Web Scraping** — Extract data from any website with Crawl4AI

## Tech Stack

| Layer    | Technology                                                   |
| -------- | ------------------------------------------------------------ |
| Frontend | Next.js 15, React 19, TailwindCSS v4, Shadcn/UI, AG Grid     |
| Backend  | Next.js API Routes, AWS Lambda (Python 3.11)                 |
| AI/ML    | Vercel AI SDK, Pydantic AI, LangGraph, Google Gemini, OpenAI |
| Database | Neon PostgreSQL (serverless), DynamoDB, Drizzle ORM          |
| Auth     | Better Auth (GitHub & Google OAuth)                          |
| Queue    | Upstash QStash, AWS SQS                                      |
| Cache    | Upstash Redis                                                |
| Storage  | Cloudflare R2                                                |
| Workers  | Cloudflare Workers (Hono)                                    |
| Infra    | AWS SAM, Kubernetes (Civo)                                   |

## Getting Started

### Prerequisites

- Node.js 20+
- pnpm (recommended) or npm
- A [Neon](https://neon.tech) PostgreSQL database (two instances: auth + features)
- AWS account (for the enrichment backend)
- Cloudflare account (for R2 storage and CSV worker)

### Quick Start

```bash
# Clone the repo
git clone https://github.com/houssammsr/blivz.git
cd blivz

# Install dependencies
pnpm install

# Copy the example env file and fill in your values
cp .env.example .env

# Run database migrations
npx drizzle-kit push       # Auth DB
npx drizzle-kit push --config drizzle-lists.config.ts  # Features DB

# Start the dev server
pnpm dev
```

The app will be running at `http://localhost:3000`.

### Deploying the Backend Services

Each backend service has its own setup guide:

| Service                | Guide                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| AWS Enrichment Backend | [`ai-enrichement-aws/aws-backend-quickstart.md`](ai-enrichement-aws/aws-backend-quickstart.md) |
| CSV Import Worker      | [`csv-import-worker/QUICKSTART.md`](csv-import-worker/QUICKSTART.md)                           |
| Crawl4AI (optional)    | [`civo-crawl4ai/README.md`](civo-crawl4ai/README.md)                                           |

### Adding Integrations

Want to add a new data provider? Follow the step-by-step guide:

> [`add-integrations.mkd`](add-integrations.mkd) — covers the full flow from research to deployment

## Contributing

We welcome contributions! Please read our [Contributing Guide](CONTRIBUTING.md) to get started.

Look for issues labeled [`good first issue`](https://github.com/houssammsr/blivz/labels/good%20first%20issue) if you're new to the project.

## License

Copyright (c) 2026 Houssam Mansour. Licensed under the [GNU Affero General Public License v3.0](LICENSE).
