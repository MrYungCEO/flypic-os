/**
 * Dunning email templates — rendered HTML + text.
 *
 * Uses the shared email layout so branding stays consistent with welcome /
 * payment-receipt. All CTAs point to /account/billing/update-payment which
 * redirects to the provider's card update flow.
 */

import { cta, escape, getAppUrl, paragraph, renderLayout } from '@/lib/email/templates/layout';

export type DunningEmailType =
  | 'initial_failure'
  | 'retry_reminder'
  | 'final_warning'
  | 'suspension'
  | 'recovered';

export interface DunningEmailVars {
  displayName?: string | null;
  email: string;
  planName: string;
  amountUsd: number;
  attemptNumber: number;
  nextRetryAt?: Date | null;
  daysUntilSuspension?: number;
  suspendedAt?: Date | null;
  failureMessage?: string | null;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

function updateLink(): string {
  return `${getAppUrl()}/account/billing/update-payment`;
}

function nameOf(vars: DunningEmailVars): string {
  return (vars.displayName || vars.email.split('@')[0] || 'there').trim();
}

function fmtDate(d: Date | null | undefined): string {
  if (!d) return 'soon';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function fmtMoney(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

function renderInitial(vars: DunningEmailVars): RenderedEmail {
  const name = nameOf(vars);
  const url = updateLink();
  const subject = `Action needed: we couldn't process your ${escape(vars.planName)} payment`;
  const body = `
    ${paragraph(`Hey <strong>${escape(name)}</strong> — we tried to charge your card for the <strong>${escape(vars.planName)}</strong> plan (${escape(fmtMoney(vars.amountUsd))}) and it didn't go through.`)}
    ${vars.failureMessage ? paragraph(`<em style="color:#9CA3AF;">Reason from your bank: ${escape(vars.failureMessage)}</em>`) : ''}
    ${paragraph(`No panic — your account is still active. We'll try again automatically on <strong>${escape(fmtDate(vars.nextRetryAt))}</strong>. To avoid any interruption, update your payment method now and we'll retry immediately.`)}
    ${cta('Update payment method', url)}
    ${paragraph(`If you think this is a mistake or need help, just reply to this email.`)}
  `;
  const html = renderLayout({
    previewText: `Your ${vars.planName} payment of ${fmtMoney(vars.amountUsd)} failed — update your card to keep access.`,
    heading: `We couldn't process your payment`,
    bodyHtml: body,
  });
  const text = [
    `Hey ${name} —`,
    ``,
    `We tried to charge your card for the ${vars.planName} plan (${fmtMoney(vars.amountUsd)}) and it didn't go through.`,
    vars.failureMessage ? `Reason: ${vars.failureMessage}` : '',
    ``,
    `Your account is still active. We'll automatically retry on ${fmtDate(vars.nextRetryAt)}.`,
    `Update your card now to retry immediately: ${url}`,
    ``,
    `— the flypic team`,
  ].filter(Boolean).join('\n');
  return { subject, html, text };
}

function renderReminder(vars: DunningEmailVars): RenderedEmail {
  const name = nameOf(vars);
  const url = updateLink();
  const days = vars.daysUntilSuspension ?? 7;
  const subject = `Still couldn't process your payment — ${days} days until your account pauses`;
  const body = `
    ${paragraph(`Hey <strong>${escape(name)}</strong> — we tried again to charge your card for <strong>${escape(vars.planName)}</strong> (${escape(fmtMoney(vars.amountUsd))}) and it still didn't go through.`)}
    ${paragraph(`Your account is active for now, but if we can't collect payment within <strong>${days} days</strong>, access to your plan's paid features will pause.`)}
    ${cta('Fix payment method', url)}
    ${paragraph(`Most failures are cards that expired or maxed out — updating usually takes 30 seconds.`)}
  `;
  const html = renderLayout({
    previewText: `${days} days until access pauses — update your card to avoid interruption.`,
    heading: `Still couldn't process your payment`,
    bodyHtml: body,
  });
  const text = [
    `Hey ${name} —`,
    ``,
    `We retried your ${vars.planName} payment (${fmtMoney(vars.amountUsd)}) and it still failed.`,
    ``,
    `Your account is active for now. Access pauses in ${days} days if payment isn't resolved.`,
    `Update your card: ${url}`,
    ``,
    `— the flypic team`,
  ].join('\n');
  return { subject, html, text };
}

function renderFinalWarning(vars: DunningEmailVars): RenderedEmail {
  const name = nameOf(vars);
  const url = updateLink();
  const subject = `Final notice: your flypic account pauses tomorrow`;
  const body = `
    ${paragraph(`Hey <strong>${escape(name)}</strong> — this is our last heads-up before paid access pauses.`)}
    ${paragraph(`We've tried <strong>3 times</strong> to charge your card for <strong>${escape(vars.planName)}</strong> (${escape(fmtMoney(vars.amountUsd))}) without success. One last retry is scheduled, and if it fails your account will be suspended — the paid features of your plan will stop working.`)}
    ${cta('Update payment method now', url)}
    ${paragraph(`Your work and history stay safe. As soon as we can collect payment, everything switches back on automatically.`)}
  `;
  const html = renderLayout({
    previewText: `Last retry coming — update your card now to avoid account pause.`,
    heading: `Final notice before account pause`,
    bodyHtml: body,
  });
  const text = [
    `Hey ${name} —`,
    ``,
    `Last chance before paid access pauses.`,
    `We've tried 3 times to charge your card for ${vars.planName} (${fmtMoney(vars.amountUsd)}). One retry left.`,
    ``,
    `Update your card: ${url}`,
    ``,
    `Your work stays safe — access resumes the moment payment clears.`,
    ``,
    `— the flypic team`,
  ].join('\n');
  return { subject, html, text };
}

function renderSuspension(vars: DunningEmailVars): RenderedEmail {
  const name = nameOf(vars);
  const url = updateLink();
  const subject = `Your flypic account has been paused`;
  const body = `
    ${paragraph(`Hey <strong>${escape(name)}</strong> — we weren't able to collect payment for your <strong>${escape(vars.planName)}</strong> plan (${escape(fmtMoney(vars.amountUsd))}) after 4 retries, so we've paused paid access.`)}
    ${paragraph(`Your generations, projects, and assets are all safe. To turn paid features back on, update your payment method and we'll run one immediate retry.`)}
    ${cta('Reactivate account', url)}
    ${paragraph(`If you'd like to cancel instead, just reply to this email and we'll sort it out — no hassle.`)}
  `;
  const html = renderLayout({
    previewText: `Paid access paused. Update payment to reactivate.`,
    heading: `Your account is paused`,
    bodyHtml: body,
  });
  const text = [
    `Hey ${name} —`,
    ``,
    `After 4 retries we couldn't collect payment for ${vars.planName} (${fmtMoney(vars.amountUsd)}), so paid access is paused.`,
    `Your data is safe. Update your card and access resumes immediately: ${url}`,
    ``,
    `Want to cancel instead? Just reply.`,
    ``,
    `— the flypic team`,
  ].join('\n');
  return { subject, html, text };
}

function renderRecovered(vars: DunningEmailVars): RenderedEmail {
  const name = nameOf(vars);
  const subject = `You're all set — payment went through 🎉`;
  const body = `
    ${paragraph(`Hey <strong>${escape(name)}</strong> — quick update: the payment for your <strong>${escape(vars.planName)}</strong> plan (${escape(fmtMoney(vars.amountUsd))}) cleared.`)}
    ${paragraph(`Everything's active again. Thanks for sticking with us.`)}
    ${cta('Back to the studio', `${getAppUrl()}/app`)}
  `;
  const html = renderLayout({
    previewText: `Your payment cleared — paid access is back on.`,
    heading: `Payment recovered`,
    bodyHtml: body,
  });
  const text = [
    `Hey ${name} —`,
    ``,
    `Your ${vars.planName} payment of ${fmtMoney(vars.amountUsd)} cleared. Everything's active again.`,
    ``,
    `${getAppUrl()}/app`,
    ``,
    `— the flypic team`,
  ].join('\n');
  return { subject, html, text };
}

export function renderDunningEmail(type: DunningEmailType, vars: DunningEmailVars): RenderedEmail {
  switch (type) {
    case 'initial_failure': return renderInitial(vars);
    case 'retry_reminder': return renderReminder(vars);
    case 'final_warning': return renderFinalWarning(vars);
    case 'suspension': return renderSuspension(vars);
    case 'recovered': return renderRecovered(vars);
  }
}

/** Map attempt number → email type used in that step's retry. */
export function emailTypeForAttempt(attemptNumber: number, maxAttempts: number): DunningEmailType {
  if (attemptNumber === 1) return 'initial_failure';
  if (attemptNumber >= maxAttempts) return 'final_warning';
  return 'retry_reminder';
}
