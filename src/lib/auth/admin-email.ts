/**
 * Bootstrap admin email allowlist & default alert recipient helpers.
 *
 * Security model:
 * - Bootstrap admin emails are read strictly from server environment variables:
 *   `ADMIN_EMAILS` (comma-separated), `ADMIN_EMAIL`, and `OWNER_EMAIL`.
 * - When none of those environment variables are configured, the bootstrap
 *   allowlist is empty and `isBootstrapAdminEmail` ALWAYS fails closed (`false`).
 * - No personal or hardcoded email addresses are ever embedded in source code.
 */

export function getBootstrapAdminEmails(env: NodeJS.ProcessEnv = process.env): Set<string> {
  const emails = new Set<string>();
  const rawSources = [env.ADMIN_EMAILS, env.ADMIN_EMAIL, env.OWNER_EMAIL];

  for (const raw of rawSources) {
    if (!raw) continue;
    for (const part of raw.split(',')) {
      const normalized = part.trim().toLowerCase();
      if (normalized) {
        emails.add(normalized);
      }
    }
  }

  return emails;
}

export function isBootstrapAdminEmail(
  email: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  const allowlist = getBootstrapAdminEmails(env);
  if (allowlist.size === 0) return false;
  return allowlist.has(normalized);
}

export function getDefaultAlertEmail(env: NodeJS.ProcessEnv = process.env): string {
  const primary = (env.ALERT_EMAIL_TO ?? '').trim();
  if (primary) return primary;
  return (env.ADMIN_EMAIL ?? '').trim();
}
