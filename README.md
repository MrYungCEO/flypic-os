# FlyPic (Open Core)

**FlyPic** is a local-first, open-core AI image and video studio built by **Kingly Intelligence Systems LLC**. Run local models on your own GPU or connect your own API keys (BYOK) across leading AI providers with zero usage markup, available both as a cross-platform **Electron Desktop App** (Linux, Windows, macOS) and a self-hostable **Next.js Web Studio**.

- **Repository:** [https://github.com/MrYungCEO/flypic-os](https://github.com/MrYungCEO/flypic-os)
- **Website & Hosted Cloud:** [https://flypic.ai](https://flypic.ai)
- **License:** [Apache License 2.0](./LICENSE)

---

## Features

- **Free Local-First Desktop App:** Runs directly on Linux (AppImage, `.deb`, `.tar.gz`), Windows (`.exe`), and macOS (Apple Silicon `.dmg`) with automatic updates from GitHub Releases (`MrYungCEO/flypic-os`).
- **Bring Your Own Keys (BYOK):** Run image, video, audio, and LLM models directly on your own provider API keys (OpenRouter, Replicate, Google Gemini, OpenAI, Higgsfield, ElevenLabs, and more) with encrypted storage at rest. See [docs/BYOK.md](./docs/BYOK.md).
- **Local AI Models & Motion Pipelines:** Native support for local model execution and local provider workers. See [docs/DESKTOP.md](./docs/DESKTOP.md) and [docs/LOCAL_MODELS.md](./docs/LOCAL_MODELS.md).
- **Visual Workflows & MCP Integration:** Node-based workflow builder, generation history, and Model Context Protocol (MCP) automation support.
- **Fail-Closed Admin Security:** Admin bootstrap access and operational alert recipients are configured strictly through environment variables (`ADMIN_EMAILS`, `ADMIN_EMAIL`, `OWNER_EMAIL`, `ALERT_EMAIL_TO`) with zero hardcoded credentials or personal emails.

---

## Tech Stack

- **Web Studio:** Next.js (App Router), React 19, TypeScript, Tailwind CSS
- **Desktop Shell:** Electron, `electron-builder`, `electron-updater`
- **Database:** Prisma ORM (SQLite / PostgreSQL)
- **Authentication:** Clerk (optional / cloud & self-hosted multi-user mode)

---

## Getting Started

### Prerequisites

- Node.js 20+
- npm 10+

### 1. Clone & Install

```bash
git clone https://github.com/MrYungCEO/flypic-os.git
cd flypic-os
npm ci
npm run desktop:install
```

### 2. Configure Environment (Web / Self-Hosted Mode)

Create a `.env` file in the repository root (see [docs/ENV_VARIABLES.md](./docs/ENV_VARIABLES.md) for the complete reference):

```env
# Database
DATABASE_URL="file:./dev.db"

# Clerk Authentication (for multi-user web deployments)
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...

# App URL
NEXT_PUBLIC_SITE_URL=http://localhost:3000

# BYOK AES-256-GCM key (64 hex chars: `openssl rand -hex 32`)
BYOK_ENCRYPTION_KEY=...

# Admin Bootstrap & Operational Alerts (fail-closed when unset)
ADMIN_EMAILS=admin@example.com
ALERT_EMAIL_TO=ops@example.com
```

### 3. Run Locally

```bash
# Web development server
npx prisma generate
npm run dev

# Desktop development mode
npm run desktop:dev
```

### 4. Verification & Tests

```bash
npm run desktop:typecheck
npm run test:desktop:readiness
npm run test:desktop-downloads
npm run test:byok
npx tsx --test src/lib/auth/__tests__/admin-email.test.ts
```

---

## Open Core vs. Hosted Cloud

FlyPic Open Core (`MrYungCEO/flypic-os`) is free and open source under the **Apache License 2.0**.

If you prefer managed cloud hosting, managed batch/scheduled pipelines, encrypted cross-device Kingly Suite sync, or commercial white-label/OEM licensing, see [COMMERCIAL.md](./COMMERCIAL.md) and [https://flypic.ai](https://flypic.ai).

---

## License & Legal

FlyPic Open Core is licensed under the **Apache License, Version 2.0**.

- **[LICENSE](./LICENSE)** — Full Apache License 2.0 text
- **[NOTICE](./NOTICE)** — Copyright and third-party component notices (`libvips` LGPL-3.0, `jszip` MIT)
- **[TRADEMARKS.md](./TRADEMARKS.md)** — FlyPic & Kingly Intelligence Systems LLC trademark and fork rebranding policy (Apache-2.0 §6)
- **[COMMERCIAL.md](./COMMERCIAL.md)** — Open Core vs. FlyPic Pro / Kingly Suite Pro & Agency hosted cloud and commercial/OEM licensing
- **[SECURITY.md](./SECURITY.md)** — Private vulnerability reporting and disclosure policy
- **[CONTRIBUTING.md](./CONTRIBUTING.md)** — Contributor workflow, Apache-2.0 §5, and DCO 1.1 sign-off
- **[CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)** — Contributor Covenant 2.1 community standards
