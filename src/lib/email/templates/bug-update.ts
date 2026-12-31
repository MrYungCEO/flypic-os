import { cta, escape, getAppUrl, paragraph, renderLayout, highlightBox, BRAND } from './layout';

export interface BugUpdateVars {
  displayName?: string | null;
  email: string;
  bugTitle: string;
  bugId: string;
  statusLabel: string;              // e.g. "Fixed", "In progress"
  statusTone: 'fixed' | 'in-progress' | 'acknowledged' | 'wontfix' | 'open';
  body: string;                     // admin-authored update body
  subjectOverride?: string;         // optional admin-supplied subject
  linkLabel?: string;               // CTA label override
}

export function renderBugUpdate(vars: BugUpdateVars): { subject: string; html: string; text: string } {
  const name = (vars.displayName || vars.email.split('@')[0] || 'there').trim();
  const url = getAppUrl();
  const deepLink = `${url}/errors/${encodeURIComponent(vars.bugId)}`;

  const subject = vars.subjectOverride?.trim() || `[${vars.statusLabel}] ${truncate(vars.bugTitle, 70)}`;

  const toneColor =
    vars.statusTone === 'fixed'
      ? BRAND.success
      : vars.statusTone === 'in-progress'
        ? BRAND.primary
        : vars.statusTone === 'acknowledged'
          ? BRAND.primaryLight
          : vars.statusTone === 'wontfix'
            ? BRAND.textMuted
            : BRAND.warning;

  const statusBadge = `
    <div style="margin:0 0 18px 0;">
      <span style="display:inline-block;padding:5px 12px;border-radius:999px;background:${toneColor}22;color:${toneColor};font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">
        ${escape(vars.statusLabel)}
      </span>
    </div>
  `;

  const bodyHtml = escape(vars.body).replace(/\n/g, '<br />');

  const body = `
    ${paragraph(`Hey <strong style="color:${BRAND.white}">${escape(name)}</strong> — an update on a bug you reported or followed:`)}
    ${statusBadge}
    ${paragraph(`<strong style="color:${BRAND.white}">${escape(vars.bugTitle)}</strong>`)}
    ${highlightBox(`<div style="font-size:14px;line-height:1.7;color:${BRAND.text};">${bodyHtml}</div>`)}
    ${cta(vars.linkLabel || 'View the bug thread', deepLink)}
    ${paragraph(`<span style="color:${BRAND.textSecondary};font-size:13px;">Comments and status changes are tracked at <a href="${deepLink}" style="color:${BRAND.primaryLight};">${deepLink.replace(/^https?:\/\//, '')}</a>.</span>`)}
  `;

  const html = renderLayout({
    previewText: truncate(vars.body, 120),
    heading: 'Bug update',
    subheading: vars.bugTitle,
    bodyHtml: body,
  });

  const text = [
    `Hey ${name},`,
    ``,
    `Status: ${vars.statusLabel}`,
    `Bug: ${vars.bugTitle}`,
    ``,
    vars.body,
    ``,
    `View the thread: ${deepLink}`,
    ``,
    `— the FlyPic team`,
  ].join('\n');

  return { subject, html, text };
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max - 1).trimEnd() + '…';
}
