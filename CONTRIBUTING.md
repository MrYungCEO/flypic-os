# Contributing to FlyPic

Thank you for your interest in contributing to **FlyPic** (`MrYungCEO/flypic-os`)! FlyPic Open Core is maintained by **Kingly Intelligence Systems LLC** under the [Apache License, Version 2.0](./LICENSE).

Before contributing, please review our [Code of Conduct](./CODE_OF_CONDUCT.md), [Trademark Policy](./TRADEMARKS.md), and [Security Policy](./SECURITY.md).

---

## Getting Started

### 1. Fork & Clone

```bash
git clone https://github.com/MrYungCEO/flypic-os.git
cd flypic-os
npm ci
npm run desktop:install
```

### 2. Create a Feature Branch

Create a descriptive branch from `main`:

```bash
git checkout -b feat/my-improvement
```

### 3. Run Local Checks & Tests

Before opening a pull request, run the relevant checks locally:

```bash
npm run desktop:typecheck
npm run test:desktop:readiness
npm run test:desktop-downloads
npm run test:byok
npx tsx --test src/lib/auth/__tests__/admin-email.test.ts
```

Make sure you do **not** commit secrets, personal email addresses, `.env` files, or build outputs.

### 4. Commit with DCO Sign-off

Sign off every commit using `git commit -s` to append a `Signed-off-by` trailer:

```bash
git commit -s -m "feat: describe your change"
```

### 5. Open a Pull Request

Push your branch to your fork and open a Pull Request against `main` at:
[https://github.com/MrYungCEO/flypic-os/pulls](https://github.com/MrYungCEO/flypic-os/pulls)

Please include:
- A clear summary of what changed and why.
- Test output or reproduction steps confirming the fix or feature.
- Links to any related GitHub issues.

---

## Licensing & Contribution Terms

### Apache License 2.0 — Section 5 (Submission of Contributions)

Unless you explicitly state otherwise, any Contribution intentionally submitted for inclusion in FlyPic by you to **Kingly Intelligence Systems LLC** shall be licensed under the terms and conditions of the **Apache License, Version 2.0** (see [LICENSE](./LICENSE)), without any additional terms or conditions.

### Developer Certificate of Origin (DCO 1.1)

By signing off your commits (`Signed-off-by: Your Name <your.email@example.com>`), you certify that:

1. The contribution was created in whole or in part by you and you have the right to submit it under the Apache License 2.0; **or**
2. The contribution is based upon previous work that, to the best of your knowledge, is covered under an appropriate open-source license and you have the right under that license to submit that work with modifications under the Apache License 2.0; **or**
3. The contribution was provided directly to you by someone who certified (1), (2), or (3) and you have not modified it; **and**
4. You understand and agree that this project and the contribution are public and that a record of the contribution (including all personal information you submit with it, including your sign-off) is maintained indefinitely and may be redistributed consistent with this project or the Apache License 2.0.

See [https://developercertificate.org/](https://developercertificate.org/) for the canonical DCO 1.1 specification.

---

## Security & Trademarks

- **Security Vulnerabilities:** Do not submit security reports via public issues or PRs. Follow [SECURITY.md](./SECURITY.md).
- **Trademarks:** Contributions do not grant rights to use FlyPic or Kingly trademarks. See [TRADEMARKS.md](./TRADEMARKS.md).
