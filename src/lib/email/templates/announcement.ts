import { cta, escape, getAppUrl, paragraph, renderLayout, BRAND } from './layout';

export interface AnnouncementVars {
  displayName?: string | null;
  email: string;
  subject: string;
  heading: string;
  body: string;                 // admin-authored markdown-ish plaintext body
  ctaLabel?: string;
  ctaUrl?: string;
}

export function renderAnnouncement(vars: AnnouncementVars): { subject: string; html: string; text: string } {
  const name = (vars.displayName || vars.email.split('@')[0] || 'there').trim();
  const url = getAppUrl();
  const ctaLabel = vars.ctaLabel?.trim();
  const ctaUrl = vars.ctaUrl?.trim() || `${url}/app`;

  const bodyHtml = escape(vars.body).replace(/\n\n+/g, '</p><p style="margin:0 0 16px 0;line-height:1.7;">').replace(/\n/g, '<br />');

  const body = `
    ${paragraph(`Hey <strong style="color:${BRAND.white}">${escape(name)}</strong>,`)}
    <p style="margin:0 0 16px 0;line-height:1.7;color:${BRAND.text};">${bodyHtml}</p>
    ${ctaLabel ? cta(ctaLabel, ctaUrl) : cta('Open FlyPic', `${url}/app`)}
    ${paragraph(`<span style="color:${BRAND.textSecondary};font-size:13px;">— the FlyPic team</span>`)}
  `;

  const html = renderLayout({
    previewText: truncate(vars.body, 120),
    heading: vars.heading,
    bodyHtml: body,
  });

  const text = [
    `Hey ${name},`,
    ``,
    vars.body,
    ``,
    ctaLabel ? `${ctaLabel}: ${ctaUrl}` : `Open FlyPic: ${url}/app`,
    ``,
    `— the FlyPic team`,
  ].join('\n');

  return { subject: vars.subject, html, text };
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max - 1).trimEnd() + '…';
}
