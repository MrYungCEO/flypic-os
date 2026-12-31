<p align="center">
  <a href="https://flypic.ai">
    <img src="./.github/assets/hero-banner.png" alt="FlyPic — Open-Source Local-First AI Image & Video Studio" width="100%" />
  </a>
</p>

<h3 align="center">
  Local-first AI image &amp; video studio — run local GPU models or bring your own API keys with zero usage markup.
</h3>

<p align="center">
  <strong>Local GPU Models · Motion Pipelines · Visual Workflows · Pure BYOK · Free Desktop App · MCP Server</strong><br/>
  Zero account required in Desktop Mode. Encrypted local keys. Seamless handoffs to InfiniBot &amp; RoboVoice.
</p>

<p align="center">
  <a href="https://github.com/MrYungCEO/flypic-os/stargazers"><img src="https://img.shields.io/github/stars/MrYungCEO/flypic-os?style=for-the-badge&logo=github&color=8B5CF6&labelColor=111318" alt="GitHub Stars" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-Apache_2.0-3B82F6?style=for-the-badge&logo=apache&logoColor=white&labelColor=111318" alt="License: Apache-2.0" /></a>
  <a href="https://github.com/MrYungCEO/flypic-os/releases"><img src="https://img.shields.io/badge/Desktop-Linux_%7C_Win_%7C_Mac-10B981?style=for-the-badge&logo=electron&logoColor=white&labelColor=111318" alt="Electron Desktop App" /></a>
  <img src="https://img.shields.io/badge/Next.js_16-React_19-6366F1?style=for-the-badge&logo=nextdotjs&logoColor=white&labelColor=111318" alt="Next.js 16 & React 19" />
  <a href="https://flypic.ai"><img src="https://img.shields.io/badge/FlyPic_Cloud-flypic.ai-A855F7?style=for-the-badge&labelColor=111318" alt="FlyPic Cloud" /></a>
</p>

<p align="center">
  <a href="#-30-second-quick-start"><strong>Quick Start</strong></a> ·
  <a href="#-features"><strong>Features</strong></a> ·
  <a href="#-kingly-open-source-ai-suite"><strong>Suite Ecosystem</strong></a> ·
  <a href="#-open-core-vs-learn-pro--agency"><strong>Pricing &amp; Learn</strong></a> ·
  <a href="#-self-hosted--developer-setup"><strong>Self-Host &amp; Docs</strong></a> ·
  <a href="#-contributing--license"><strong>License</strong></a>
</p>

---

<p align="center">
  <img src="./.github/assets/studio-showcase.png" alt="FlyPic Local-First AI Image & Video Studio Workspace" width="96%" />
  <br/>
  <sub><em>FlyPic Studio — local GPU inference, zero-markup BYOK provider routing, node-based visual workflows, and direct voiceover handoff to RoboVoice.</em></sub>
</p>

---

## ⚡ 30-Second Quick Start

### Option 1: Free Local-First Desktop App *(No Account or Database Required)*

Download directly from **[GitHub Releases](https://github.com/MrYungCEO/flypic-os/releases)** (`AppImage`, `.deb`, `.tar.gz`, Windows `.exe`, Apple Silicon `.dmg`), or run the Electron desktop studio straight from source:

```bash
git clone https://github.com/MrYungCEO/flypic-os.git
cd flypic-os
npm ci
npm run desktop:install
npm run desktop:dev
```

Boots cleanly in **offline guest mode** with zero Clerk account, zero external Postgres, and automatic updates from `MrYungCEO/flypic-os` GitHub Releases.

### Option 2: Self-Hosted Next.js Web Studio

```bash
git clone https://github.com/MrYungCEO/flypic-os.git
cd flypic-os
npm ci
npx prisma generate
npm run dev
```

Open **`http://localhost:3000`** to launch the web studio.

---

## ✨ Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🖥️ Free Local GPU &amp; Motion Pipelines</h3>
      Run local image, video, and motion-transfer pipelines on your own hardware using the built-in local provider worker with automatic VRAM checks — no cloud credits required. See <a href="./docs/LOCAL_MODELS.md"><code>LOCAL_MODELS.md</code></a>.
    </td>
    <td width="50%" valign="top">
      <h3>🔑 Pure BYOK (Zero Usage Markup)</h3>
      Bring your own API keys for <strong>OpenRouter, Replicate, Google Gemini, OpenAI, Higgsfield, ElevenLabs</strong>, and more — stored encrypted at rest with AES-256-GCM. See <a href="./docs/BYOK.md"><code>BYOK.md</code></a>.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🕸️ Visual Workflow Builder &amp; Storyboards</h3>
      Chain prompts, local models, upscalers, video trimmers, and audio synthesis on an interactive node graph (<code>@xyflow/react</code>) with full generation history and storyboard controls.
    </td>
    <td width="50%" valign="top">
      <h3>🔌 Native MCP Server &amp; OAuth</h3>
      Expose FlyPic generation tools over the <strong>Model Context Protocol (MCP)</strong> so coding agents and AI assistants can generate images, videos, and assets directly inside your workflow. See <a href="./docs/INFINIBOT_OAUTH.md"><code>INFINIBOT_OAUTH.md</code></a>.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🔗 InfiniBot &amp; RoboVoice Suite Handoffs</h3>
      Pairs natively with <a href="https://github.com/MrYungCEO/infinibot-os"><strong>InfiniBot</strong></a> for agentic content pipelines and dispatches direct local voiceover renders to <a href="https://github.com/MrYungCEO/robovoice-os"><strong>RoboVoice</strong></a> on <code>127.0.0.1:7895</code>.
    </td>
    <td width="50%" valign="top">
      <h3>🔒 Fail-Closed Security &amp; Local Privacy</h3>
      Admin bootstrap and alert routing fail closed via environment variables (<code>ADMIN_EMAILS</code>, <code>OWNER_EMAIL</code>, <code>ALERT_EMAIL_TO</code>) with zero hardcoded credentials, plus local SQLite &amp; filesystem asset storage.
    </td>
  </tr>
</table>

---

## 🧩 Kingly Open-Source AI Suite

FlyPic is the creative studio of the **Kingly Open-Source AI Suite** — three standalone **`Apache-2.0`** local-first apps that work independently and link seamlessly over local loopback (`127.0.0.1`):

<table>
  <thead>
    <tr>
      <th>App</th>
      <th>Role</th>
      <th>License</th>
      <th>Stars</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><img src="./.github/assets/logo-infinibot.png" width="24" align="absmiddle" alt="InfiniBot" />&nbsp; <a href="https://github.com/MrYungCEO/infinibot-os"><strong>InfiniBot</strong></a></td>
      <td>Personal AI OS — multi-agent desktop &amp; CLI, coding agents, browser, kanban, channels &amp; MCP</td>
      <td><code>Apache-2.0</code></td>
      <td><a href="https://github.com/MrYungCEO/infinibot-os/stargazers"><img src="https://img.shields.io/github/stars/MrYungCEO/infinibot-os?style=flat-square&color=D4AF37" alt="InfiniBot Stars" /></a></td>
    </tr>
    <tr>
      <td><img src="./.github/assets/logo-flypic.png" width="24" align="absmiddle" alt="FlyPic" />&nbsp; <a href="https://github.com/MrYungCEO/flypic-os"><strong>FlyPic</strong></a></td>
      <td>Local-first AI Image &amp; Video Studio — local GPU models, BYOK providers &amp; visual workflows</td>
      <td><code>Apache-2.0</code></td>
      <td><a href="https://github.com/MrYungCEO/flypic-os/stargazers"><img src="https://img.shields.io/github/stars/MrYungCEO/flypic-os?style=flat-square&color=8B5CF6" alt="FlyPic Stars" /></a></td>
    </tr>
    <tr>
      <td><img src="./.github/assets/logo-robovoice.png" width="24" align="absmiddle" alt="RoboVoice" />&nbsp; <a href="https://github.com/MrYungCEO/robovoice-os"><strong>RoboVoice</strong></a></td>
      <td>Local-first AI Voice Assistant &amp; Runtime — sub-second local STT/TTS, LiveKit, Ollama &amp; n8n</td>
      <td><code>Apache-2.0</code></td>
      <td><a href="https://github.com/MrYungCEO/robovoice-os/stargazers"><img src="https://img.shields.io/github/stars/MrYungCEO/robovoice-os?style=flat-square&color=10B981" alt="RoboVoice Stars" /></a></td>
    </tr>
  </tbody>
</table>

```mermaid
flowchart LR
  PROMPT["Prompt / Storyboard\n& Visual Workflow Graph"] --> ROUTER["FlyPic Studio\nLocal GPU Worker or BYOK"]
  ROUTER --> LOCAL["Local Models\nImage · Video · Motion Swap"]
  ROUTER --> CLOUD["BYOK Providers\nOpenRouter · Replicate · Gemini · OpenAI"]
  LOCAL --> EXPORT["4K Media Library\n& Local Storage"]
  CLOUD --> EXPORT
  IB["InfiniBot OS\n127.0.0.1:18789"] <-->|"MCP / OAuth"| ROUTER
  EXPORT -->|"POST /api/handoff/voiceover\n127.0.0.1:7895"| RV["RoboVoice Runtime"]
```

---

## 💎 Open Core vs. Learn, Pro & Agency

| Capability | **Open Core (`Apache-2.0` · Free)** | **InfiniBot Learn + Cloud (`$19/mo`)** | **Suite Pro (`$49/mo`)** | **Agency (`$199/mo+`)** |
| --- | :---: | :---: | :---: | :---: |
| Electron Desktop App (Offline Guest Mode, Zero Account) | ✅ | ✅ | ✅ | ✅ |
| Local GPU Models, Motion Pipelines &amp; Pure BYOK (Zero Markup) | ✅ | ✅ | ✅ | ✅ |
| **InfiniBot Learn** (FlyPic Workflows, AI Agents, RoboVoice &amp; 7-Day Challenge) + Wake-on-Use Cloud | Starter Pack | ✅ | ✅ | ✅ |
| Hosted Cloud GPUs, Bulk Studio, Cross-Device Sync &amp; All InfiniBot Pro Plugins | — | — | ✅ | ✅ |
| Multi-Client Workspaces, White-Label / OEM &amp; Commercial SLAs | — | — | — | ✅ ([COMMERCIAL.md](./COMMERCIAL.md)) |

> **Master FlyPic creative pipelines &amp; AI agents for `$19/mo`:** **[InfiniBot Learn + Cloud](https://cloud.infinibotos.com/learn?utm_source=flypic&utm_medium=github_readme&utm_campaign=learn_19)** — every course, visual workflow template &amp; wake-on-use InfiniBot Cloud workspace.

---

## 🛠️ Self-Hosted & Developer Setup

<details>
<summary><strong>⚙️ Environment Variables (Self-Hosted Web &amp; Multi-User Mode)</strong></summary>

Create a `.env` file in the repository root (see [docs/ENV_VARIABLES.md](./docs/ENV_VARIABLES.md) for the complete reference):

```env
# Database (SQLite for local dev or PostgreSQL for production)
DATABASE_URL="file:./dev.db"

# Clerk Authentication (optional — required only for multi-user cloud deployments)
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

</details>

<details>
<summary><strong>📦 Building Desktop Installers (Linux, Windows, macOS)</strong></summary>

```bash
# Install Electron dependencies
npm run desktop:install

# Type-check Electron main/preload + verify Next standalone build
npm run desktop:typecheck

# Package installers (AppImage, .deb, .tar.gz / .exe / .dmg)
npm run desktop:build
```

Full desktop packaging, auto-updater, and local worker documentation lives in [docs/DESKTOP.md](./docs/DESKTOP.md) and [docs/LOCAL_PROVIDER.md](./docs/LOCAL_PROVIDER.md).

</details>

<details>
<summary><strong>✅ Verification &amp; Test Suites</strong></summary>

```bash
npm run desktop:typecheck
npm run test:desktop:readiness
npm run test:desktop-downloads
npm run test:desktop
npm run test:byok
npm run test:storage
npm run test:mcp
npx tsx --test src/lib/auth/__tests__/admin-email.test.ts
```

</details>

---

## ⭐ Star History

<p align="center">
  <a href="https://star-history.com/#MrYungCEO/flypic-os&Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=MrYungCEO/flypic-os&type=Date&theme=dark" />
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=MrYungCEO/flypic-os&type=Date" />
      <img alt="FlyPic Star History Chart" src="https://api.star-history.com/svg?repos=MrYungCEO/flypic-os&type=Date" width="85%" />
    </picture>
  </a>
</p>

<p align="center">
  <strong>If FlyPic powers your local AI studio or creative workflows, please ⭐ star this repository to support open-source local-first AI!</strong>
</p>

---

## 🤝 Contributing & License

- **License:** Open-source core licensed under **[Apache License, Version 2.0](./LICENSE)** (`© 2026 Kingly Intelligence Systems LLC`).
- **Governance &amp; Legal:** [`NOTICE`](./NOTICE) (`libvips` LGPL-3.0, `jszip` MIT notices) · [`TRADEMARKS.md`](./TRADEMARKS.md) · [`COMMERCIAL.md`](./COMMERCIAL.md) · [`SECURITY.md`](./SECURITY.md) · [`CONTRIBUTING.md`](./CONTRIBUTING.md) · [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md)
