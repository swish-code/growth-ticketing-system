import nodemailer from 'nodemailer';
import { approversFor, entityNounFor, getTab, tabName, type Ticket } from '../shared/spec';
import type { Actor } from './tickets';

/**
 * Email notifications for request lifecycle events.
 *
 * Entirely driven by environment variables and silently disabled until they
 * are set, so the app never depends on a mail server being reachable:
 *
 *   SMTP_HOST     e.g. smtp.gmail.com
 *   SMTP_PORT     default 587 (465 implies TLS)
 *   SMTP_SECURE   'true' to force implicit TLS
 *   SMTP_USER     mailbox username
 *   SMTP_PASS     mailbox password / app password
 *   MAIL_FROM     optional From header, defaults to SMTP_USER
 *   MAIL_CC       optional, comma-separated — CC'd on every notification
 *                 in addition to the requester/assignee/actor
 *   APP_URL       link target in the emails
 *
 * Sending is always fire-and-forget: a mail failure must never fail or slow
 * the API request that triggered it.
 */

const host = process.env.SMTP_HOST;
const port = Number(process.env.SMTP_PORT ?? 587);
const secure = process.env.SMTP_SECURE === 'true' || port === 465;
const smtpUser = process.env.SMTP_USER;
const smtpPass = process.env.SMTP_PASS;
const fromAddress =
  process.env.MAIL_FROM ?? (smtpUser ? `Growth Department <${smtpUser}>` : undefined);
const ccAddresses = (process.env.MAIL_CC ?? '')
  .split(',')
  .map((e) => e.trim())
  .filter(Boolean);
const appUrl = (
  process.env.APP_URL ?? 'https://growth-ticketing-system-production.up.railway.app'
).replace(/\/+$/, '');

export const mailEnabled = Boolean(host && smtpUser && smtpPass);

const transporter = mailEnabled
  ? nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user: smtpUser as string, pass: smtpPass as string },
    })
  : null;

export function logMailStatus(): void {
  console.log(
    mailEnabled
      ? `Email notifications enabled via ${host}:${port}`
      : 'Email notifications disabled — set SMTP_HOST, SMTP_USER and SMTP_PASS to enable them.',
  );
}

/* ------------------------------------------------------------------ */
/* Event → message                                                     */
/* ------------------------------------------------------------------ */

export type TicketEventKind =
  | 'created'
  | 'approved'
  | 'rejected'
  | 'accepted'
  | 'declined'
  | 'scheduled'
  | 'done'
  | 'updated'
  | 'deleted';

interface EventCopy {
  subject: string;
  headline: string;
  line: string;
}

function copyFor(kind: TicketEventKind, ticket: Ticket, actor: Actor, detail?: string): EventCopy {
  const id = ticket.id;
  const title = ticket.title;
  const by = actor.email === 'system' ? 'the system' : `${actor.name} (${actor.email})`;
  // A tab can call itself something other than "request" in prose (Aggregator
  // Campaign → "campaign") — it reads as a tracking log, not a ticket queue,
  // so the wording shouldn't push accept/decline/assignee urgency either.
  const noun = entityNounFor(getTab(ticket.area));
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1);
  const isTracker = noun !== 'request';

  switch (kind) {
    case 'created':
      if (approversFor(ticket.area).length) {
        return {
          subject: `${Noun} ${id} needs approval — ${title}`,
          headline: `A new ${noun} is waiting for approval`,
          line: `${id} was submitted by ${by} and is on hold until it is approved.`,
        };
      }
      return {
        subject: `New ${noun} ${id} — ${title}`,
        headline: `A new ${noun} was submitted`,
        line: isTracker
          ? `${id} was submitted by ${by}.`
          : `${id} was submitted by ${by} and is waiting to be accepted.`,
      };
    case 'approved':
      return {
        subject: `${Noun} ${id} approved — ${title}`,
        headline: `${Noun} approved`,
        line: `${id} was approved by ${by} and is ready to be accepted.`,
      };
    case 'rejected':
      return {
        subject: `${Noun} ${id} declined — ${title}`,
        headline: `${Noun} declined`,
        line: `${id} was declined by ${by} before it went any further.${detail ? ` Reason: ${detail}` : ''}`,
      };
    case 'accepted':
      return {
        subject: `${id} accepted — ${title}`,
        headline: `${Noun} accepted`,
        line: `${id} was accepted by ${by} and is now in progress, assigned to them.`,
      };
    case 'declined':
      return {
        subject: `${id} declined — ${title}`,
        headline: `${Noun} declined`,
        line: `${id} was declined by ${by}.${detail ? ` Reason: ${detail}` : ''}`,
      };
    case 'scheduled':
      return {
        subject: `${id} scheduled — ${title}`,
        headline: `${Noun} scheduled`,
        line: `${id} was scheduled by ${by} and will complete automatically on ${ticket.campaignDate}.`,
      };
    case 'done':
      return {
        subject: `${id} completed — ${title}`,
        headline: `${Noun} completed`,
        line: `${id} was marked as done by ${by}.`,
      };
    case 'deleted':
      return {
        subject: `${id} deleted — ${title}`,
        headline: `${Noun} deleted`,
        line: `${id} was deleted by ${by}.`,
      };
    case 'updated':
    default:
      return {
        subject: `${id} updated — ${title}`,
        headline: `${Noun} updated`,
        line: `${id} was updated by ${by}.${detail ? ` ${detail}` : ''}`,
      };
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Same display rule as the client's displayValue() — array joined, blank/missing shows a dash. */
function fieldDisplayValue(value: unknown): string {
  if (Array.isArray(value)) return value.join(', ');
  if (value === undefined || value === null || value === '') return '—';
  return String(value);
}

function renderHtml(copy: EventCopy, ticket: Ticket): string {
  const tab = getTab(ticket.area);
  const noun = entityNounFor(tab);
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1);
  const fact = (label: string, value: string) => `
    <tr>
      <td style="padding:6px 14px 6px 0;color:#7d71a3;font-size:12px;text-transform:uppercase;letter-spacing:.06em;white-space:nowrap;vertical-align:top;">${label}</td>
      <td style="padding:6px 0;color:#221540;font-size:14px;font-weight:600;">${escapeHtml(value)}</td>
    </tr>`;

  // Every submitted field, not just the fixed meta facts — Brand is skipped
  // here since it's already shown above.
  const fieldFacts = (tab?.fields ?? [])
    .filter((field) => field.label !== 'Brand' && ticket.data[field.label] !== undefined)
    .map((field) => fact(field.label, fieldDisplayValue(ticket.data[field.label])))
    .join('');

  return `
  <div style="margin:0;padding:24px;background:#f4f2fd;font-family:'Segoe UI',system-ui,Arial,sans-serif;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e6e1f5;">
      <div style="padding:18px 24px;background:linear-gradient(120deg,#22d3ee 0%,#a78bfa 55%,#f472b6 100%);">
        <span style="font-size:15px;font-weight:800;color:#150a3d;">Growth Department</span>
        <span style="font-size:12px;color:#2b1a5e;opacity:.8;"> · Campaign Requests</span>
      </div>
      <div style="padding:24px;">
        <h2 style="margin:0 0 6px;font-size:18px;color:#221540;">${escapeHtml(copy.headline)}</h2>
        <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#55487c;">${escapeHtml(copy.line)}</p>
        <table style="border-collapse:collapse;margin-bottom:20px;">
          ${fact(Noun, ticket.id)}
          ${fact('Title', ticket.title)}
          ${fact('Tab', tabName(ticket.area))}
          ${fact('Brand', ticket.brand)}
          ${fact('Status', ticket.status)}
          ${fieldFacts}
        </table>
        <a href="${appUrl}"
           style="display:inline-block;padding:10px 22px;border-radius:999px;background:#6d28d9;color:#ffffff;font-size:13.5px;font-weight:700;text-decoration:none;">
          Open the system
        </a>
      </div>
      <div style="padding:12px 24px;border-top:1px solid #efecf9;font-size:11.5px;color:#9b90bd;">
        You received this because you submitted or are working on this ${noun}.
      </div>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Sending                                                             */
/* ------------------------------------------------------------------ */

function recipientsFor(kind: TicketEventKind, ticket: Ticket, actor: Actor, extra: string[]): string[] {
  // A request waiting for approval is only ever mailed to the requester and the
  // approvers — never to anyone else, so the agency cannot hear about it early.
  const approvers = kind === 'created' ? approversFor(ticket.area) : [];
  const all = [ticket.requesterEmail, ticket.ownerEmail, actor.email, ...approvers, ...extra];
  return [...new Set(all.filter((e): e is string => Boolean(e && e.includes('@'))))];
}

/**
 * Fire-and-forget notification to the requester, the assignee and the acting
 * staff member (deduplicated). Never throws.
 */
/** Every other lifecycle event (accepted/declined/scheduled/updated/deleted) is deliberately silent — email only fires for a brand-new request and its completion. */
const EMAIL_KINDS = new Set<TicketEventKind>(['created', 'approved', 'rejected', 'done']);

export function notifyTicketEvent(
  kind: TicketEventKind,
  ticket: Ticket,
  actor: Actor,
  detail?: string,
  /** Further recipients, e.g. the team that can now see an approved request. */
  extraRecipients: string[] = [],
): void {
  if (!EMAIL_KINDS.has(kind)) return;
  if (!mailEnabled || !transporter || !fromAddress) return;

  const to = recipientsFor(kind, ticket, actor, extraRecipients);
  if (!to.length) return;
  const cc = ccAddresses.filter((e) => !to.includes(e));

  const copy = copyFor(kind, ticket, actor, detail);
  const tab = getTab(ticket.area);
  const noun = entityNounFor(tab);
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1);
  const fieldLines = (tab?.fields ?? [])
    .filter((field) => field.label !== 'Brand' && ticket.data[field.label] !== undefined)
    .map((field) => `${field.label}: ${fieldDisplayValue(ticket.data[field.label])}`)
    .join('\n');
  transporter
    .sendMail({
      from: fromAddress,
      to,
      ...(cc.length ? { cc } : {}),
      subject: copy.subject,
      text: `${copy.headline}\n\n${copy.line}\n\n${Noun}: ${ticket.id}\nTitle: ${ticket.title}\nTab: ${tabName(ticket.area)}\nBrand: ${ticket.brand}\nStatus: ${ticket.status}${fieldLines ? `\n${fieldLines}` : ''}\n\n${appUrl}`,
      html: renderHtml(copy, ticket),
    })
    .then((info) => {
      const ccNote = cc.length ? `, cc ${cc.join(', ')}` : '';
      console.log(`[mail] ${kind} ${ticket.id} → ${to.join(', ')}${ccNote} (${info.messageId})`);
    })
    .catch((error) => {
      console.error(`[mail] failed to send ${kind} for ${ticket.id}:`, error);
    });
}

/* ------------------------------------------------------------------ */
/* Test email (admin button)                                           */
/* ------------------------------------------------------------------ */

/** The one mailbox the admin "Send test email" button writes to. */
export const TEST_MAIL_RECIPIENT = 'm.roushdy@swishhh.net';

export type TestMailResult =
  | { ok: true; to: string; via: string; messageId: string }
  | { ok: false; error: string; code?: string };

/**
 * Sends one real message and reports the real outcome (unlike the fire-and-forget
 * notifications, which only log). Never includes the password in anything it returns.
 */
export async function sendTestMail(requestedBy: string): Promise<TestMailResult> {
  if (!mailEnabled || !transporter || !fromAddress) {
    return {
      ok: false,
      code: 'DISABLED',
      error: 'Email is not configured: SMTP_HOST, SMTP_USER and SMTP_PASS are missing from the server .env.',
    };
  }
  const via = `${host}:${port}`;
  const sent = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  try {
    const info = await Promise.race([
      transporter.sendMail({
        from: fromAddress,
        to: TEST_MAIL_RECIPIENT,
        subject: 'Growth Department - test email',
        text: `This is a test email from the Growth Department Campaign Requests system.\n\nSent by: ${requestedBy}\nSent at: ${sent}\nVia: ${via}\n\nIf you can read this, automatic emails are working.\n\n${appUrl}`,
        html: `<div style="font-family:'Segoe UI',Arial,sans-serif;font-size:14px;color:#221540;line-height:1.6;">
          <h2 style="margin:0 0 8px;">Test email</h2>
          <p>This is a test email from the Growth Department Campaign Requests system.</p>
          <p style="color:#55487c;">Sent by <b>${escapeHtml(requestedBy)}</b> at ${escapeHtml(sent)}<br>Via ${escapeHtml(via)}</p>
          <p><b>If you can read this, automatic emails are working.</b></p>
          <p><a href="${appUrl}">Open the system</a></p></div>`,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(Object.assign(new Error('Timed out after 30 seconds waiting for the mail server.'), { code: 'ETIMEDOUT' })), 30_000),
      ),
    ]);
    console.log(`[mail] test → ${TEST_MAIL_RECIPIENT} by ${requestedBy} (${info.messageId})`);
    return { ok: true, to: TEST_MAIL_RECIPIENT, via, messageId: String(info.messageId) };
  } catch (error) {
    const err = error as { message?: string; code?: string; response?: string };
    console.error('[mail] test email failed:', error);
    const detail = [err.message, err.response && !String(err.message).includes(err.response) ? err.response : '']
      .filter(Boolean)
      .join(' - ');
    return { ok: false, code: err.code, error: detail || 'Unknown mail error.' };
  }
}
