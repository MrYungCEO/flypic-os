# Security Policy

**Kingly Intelligence Systems LLC** takes the security of **FlyPic** (`MrYungCEO/flypic-os`) and its users seriously. We appreciate responsible disclosure from the security community.

## Supported Versions

Security patches are provided for the latest release line on the `main` branch:

| Version | Supported |
| :--- | :--- |
| `0.1.x` / `main` | Yes |
| Older pre-releases / unmaintained forks | No |

## Reporting a Vulnerability

**Please do NOT report security vulnerabilities via public GitHub issues, discussions, or pull requests.**

Report vulnerabilities privately through either of the following channels:

1. **GitHub Private Vulnerability Reporting (Preferred):**
   [https://github.com/MrYungCEO/flypic-os/security/advisories/new](https://github.com/MrYungCEO/flypic-os/security/advisories/new)
2. **Email:**
   [security@flypic.ai](mailto:security@flypic.ai)

### What to Include in Your Report

To help us reproduce and remediate the issue quickly, please include:

- A clear description of the vulnerability and its potential security impact.
- Affected component(s), file paths, routes, or Electron IPC channels.
- Affected version or commit SHA.
- Step-by-step reproduction instructions or a minimal proof of concept (PoC).
- Any suggested fix or mitigation, if known.

## Disclosure & Response Process

- **Acknowledgment:** We aim to acknowledge receipt of your report within **48 hours**.
- **Triage & Updates:** We will investigate, assess severity, and keep you informed of remediation progress.
- **Coordinated Disclosure:** Once a fix is verified and released, we will coordinate public disclosure and credit reporters who wish to be acknowledged.

## Security Hardening Notes for Self-Hosters

When self-hosting the FlyPic web application:

- Set a strong 64-hex-character `BYOK_ENCRYPTION_KEY` (32 bytes) to encrypt stored user API keys at rest.
- Configure bootstrap admin access explicitly via `ADMIN_EMAILS`, `ADMIN_EMAIL`, or `OWNER_EMAIL` (admin bootstrap fails closed when unset).
- Configure operational alert recipients via `ALERT_EMAIL_TO` (or `ADMIN_EMAIL`) and restrict cron endpoints with strong secrets.
- Never commit `.env` files, provider API keys, or private signing keys to source control.
