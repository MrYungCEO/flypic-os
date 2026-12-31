import { cta, escape, getAppUrl, paragraph, renderLayout, statRow, statsTable, highlightBox, BRAND } from './layout';

export interface WeeklySummaryVars {
  displayName?: string | null;
  email: string;
  weekStart: Date;
  weekEnd: Date;
  totalGenerations: number;
  imagesGenerated: number;
  videosGenerated: number;
  /** @deprecated Ignored — FlyPic has no credits. */
  creditsUsed?: number;
  /** @deprecated Ignored — FlyPic has no credits. */
  creditsRemaining?: number;
  topModel?: string | null;
  topPromptSnippet?: string | null;
  currentStreak: number;
}

function formatDateRange(start: Date, end: Date): string {
  const fmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return `${fmt.format(start)} – ${fmt.format(end)}`;
}

export function renderWeeklySummary(vars: WeeklySummaryVars): { subject: string; html: string; text: string } {
  const name = (vars.displayName || vars.email.split('@')[0] || 'there').trim();
  const url = getAppUrl();
  const range = formatDateRange(vars.weekStart, vars.weekEnd);
  const empty = vars.totalGenerations === 0;

  const subject = empty
    ? `Your studio is waiting, ${name}`
    : `Your FlyPic week — ${vars.totalGenerations} creations`;

  const rows = [
    statRow('Generations', vars.totalGenerations.toLocaleString()),
    statRow('Images', vars.imagesGenerated.toLocaleString()),
    vars.videosGenerated > 0 ? statRow('Videos', vars.videosGenerated.toLocaleString()) : '',
    vars.topModel ? statRow('Favorite model', vars.topModel) : '',
    vars.currentStreak > 1 ? statRow('Active streak', `${vars.currentStreak} days 🔥`) : '',
  ].join('');

  const body = empty
    ? `
      ${paragraph(`Hey <strong style="color:${BRAND.white}">${escape(name)}</strong> — we didn't see you this week.`)}
      ${paragraph(`No pressure — a 60-second visit is enough to make something cool.`)}
      ${cta('Jump Back In', `${url}/app`)}
    `
    : `
      ${paragraph(`Hey <strong style="color:${BRAND.white}">${escape(name)}</strong> — here's your week at a glance.`)}
      <p style="margin:0 0 12px 0;color:${BRAND.textMuted};font-size:13px;">${escape(range)}</p>
      ${statsTable(rows)}
      ${vars.topPromptSnippet
        ? highlightBox(`
            <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.1em;color:${BRAND.textMuted};margin-bottom:6px;">Top prompt this week</div>
            <div style="font-size:14px;color:${BRAND.text};font-style:italic;line-height:1.5;">"${escape(truncate(vars.topPromptSnippet, 120))}"</div>
          `, BRAND.accent)
        : ''
      }
      ${cta('Keep Creating', `${url}/app`)}
    `;

  const html = renderLayout({
    previewText: empty
      ? `Your studio is ready whenever you are.`
      : `${vars.totalGenerations} creations this week.`,
    heading: empty ? 'Your studio misses you' : 'Your week in FlyPic',
    subheading: empty ? undefined : range,
    bodyHtml: body,
  });

  const lines = empty
    ? [
        `Hey ${name} — we didn't see you this week.`,
        `Your studio is ready whenever you are.`,
        `Jump back in: ${url}/app`,
      ]
    : [
        `Hey ${name} — your FlyPic week (${range}):`,
        `Generations: ${vars.totalGenerations}`,
        `Images: ${vars.imagesGenerated} | Videos: ${vars.videosGenerated}`,
        vars.topModel ? `Top model: ${vars.topModel}` : '',
        `Keep going: ${url}/app`,
      ];

  return { subject, html, text: lines.filter(Boolean).join('\n') };
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
}
