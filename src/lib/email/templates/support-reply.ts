import { cta, escape, getAppUrl, paragraph, renderLayout, highlightBox, BRAND } from './layout';

export interface SupportReplyVars {
  displayName?: string | null;
  email: string;
  ticketSubject: string;
  ticketId: string;
  replyBody: string;
  staffName?: string | null;
}

export function renderSupportReply(vars: SupportReplyVars): { subject: string; html: string; text: string } {
  const name = (vars.displayName || vars.email.split('@')[0] || 'there').trim();
  const staff = (vars.staffName || 'FlyPic Support').trim();
  const url = getAppUrl();
  const deepLink = `${url}/app?support=1&ticket=${encodeURIComponent(vars.ticketId)}`;

  const subject = `Reply to your ticket: ${truncate(vars.ticketSubject, 80)}`;

  const replyHtml = escape(vars.replyBody).replace(/\n/g, '<br />');

  const body = `
    ${paragraph(`Hey <strong style="color:${BRAND.white}">${escape(name)}</strong> — <strong style="color:${BRAND.white}">${escape(staff)}</strong> replied to your support ticket.`)}
    ${paragraph(`<span style="color:${BRAND.textSecondary};font-size:13px;">Ticket:</span> <strong style="color:${BRAND.white}">${escape(vars.ticketSubject)}</strong>`)}
    ${highlightBox(`<div style="font-size:14px;line-height:1.7;color:${BRAND.text};">${replyHtml}</div>`)}
    ${cta('View conversation', deepLink)}
    ${paragraph(`<span style="color:${BRAND.textSecondary};font-size:13px;">Open the support widget in FlyPic to continue the thread — we'll get notified right away.</span>`)}
  `;

  const html = renderLayout({
    previewText: truncate(vars.replyBody, 120),
    heading: 'New reply to your ticket',
    subheading: vars.ticketSubject,
    bodyHtml: body,
  });

  const text = [
    `Hey ${name},`,
    ``,
    `${staff} replied to your support ticket "${vars.ticketSubject}":`,
    ``,
    vars.replyBody,
    ``,
    `View conversation: ${deepLink}`,
    ``,
    `— the FlyPic team`,
  ].join('\n');

  return { subject, html, text };
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max - 1).trimEnd() + '…';
}
