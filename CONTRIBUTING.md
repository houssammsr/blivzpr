# Contributing to Blivz

Thanks for your interest in contributing to Blivz! This guide will help you get started.

## Getting Started

1. **Fork** the repository on GitHub
2. **Clone** your fork locally:
   ```bash
   git clone https://github.com/YOUR_USERNAME/blivz.git
   cd blivz
   ```
3. **Create a branch** for your work:
   ```bash
   git checkout -b feat/your-feature-name
   ```

## Development Setup

### Prerequisites

- Node.js 20+
- pnpm (recommended) or npm
- A [Neon](https://neon.tech) PostgreSQL account (free tier works)
- Git

### Install & Run

```bash
# Install dependencies
pnpm install

# Copy the env file and configure it
cp .env.example .env
# Edit .env with your database URLs and API keys

# Run database migrations
npx drizzle-kit push
npx drizzle-kit push --config drizzle-lists.config.ts

# Start the dev server
pnpm dev
```

### Backend Services (optional for frontend work)

If you're working on the AI enrichment or CSV import features, see:

- [AWS Backend Setup](ai-enrichement-aws/aws-backend-quickstart.md)
- [CSV Worker Setup](csv-import-worker/QUICKSTART.md)
- [Crawl4AI Setup](civo-crawl4ai/README.md)

## Branch Naming

Use these prefixes:

| Prefix   | Purpose                           |
| -------- | --------------------------------- |
| `feat/`  | New features                      |
| `fix/`   | Bug fixes                         |
| `docs/`  | Documentation changes             |
| `chore/` | Maintenance, refactoring, tooling |

Example: `feat/add-hubspot-integration`, `fix/csv-upload-timeout`

## Commit Messages

Write clear, concise commit messages:

```
feat: add ZeroBounce email validation integration
fix: handle empty CSV rows during import
docs: update AWS deployment guide
chore: upgrade Next.js to 15.4
```

## Pull Request Process

1. Push your branch to your fork
2. Open a PR against `main`
3. Fill out the PR template
4. Wait for at least **1 approval** (branch protection is enabled)
5. Address any review feedback
6. Once approved, a maintainer will merge your PR

### PR Tips

- Keep PRs focused — one feature or fix per PR
- Include screenshots for UI changes
- Reference related issues (e.g., `Closes #42`)
- Make sure `pnpm build` passes before submitting

## Adding Integrations

Want to add a new data provider (like HubSpot, Apollo, etc.)? We have a dedicated guide:

> [**add-integrations.mkd**](add-integrations.mkd) — step-by-step walkthrough from research to deployment

This is a great way to contribute, and many integration tasks are marked as `good first issue`.

## Issue Labels

When browsing issues, here's what the labels mean:

| Label              | Meaning                                  |
| ------------------ | ---------------------------------------- |
| `good first issue` | Beginner-friendly — great place to start |
| `help wanted`      | Maintainers would appreciate help here   |
| `bug`              | Something isn't working                  |
| `enhancement`      | New feature or improvement               |
| `documentation`    | Docs need updating                       |
| `area: frontend`   | Next.js frontend app                     |
| `area: backend`    | AWS Lambda backend                       |
| `area: worker`     | Cloudflare CSV worker                    |
| `area: infra`      | Infrastructure & deployment              |

## Code Style

The project uses **Prettier** and **ESLint** (both pre-configured):

```bash
# Format code
npx prettier --write .

# Lint
pnpm lint
```

- TailwindCSS for styling (no inline styles or CSS modules)
- TypeScript strict mode
- Shadcn/UI components for the UI layer

## Questions?

Open an issue with the `question` label or start a discussion. We're happy to help!
