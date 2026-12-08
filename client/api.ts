import type {
  AuditEntry,
  BulkActionResult,
  CalculatorRates,
  FormSettings,
  FormValues,
  ImportResult,
  Notification,
  Role,
  StaffMember,
  Ticket,
  TicketStatus,
  Viewer,
} from '../shared/spec';

export interface AppUser extends Viewer {
  allowedBrands: string[];
}

/** Spec §6.5 — the frontend cancels a form request after 15 seconds. */
export const SUBMIT_TIMEOUT_MS = 15_000;

export class ApiError extends Error {}

async function request<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs?: number,
): Promise<T> {
  const controller = new AbortController();
  const timer = timeoutMs ? setTimeout(() => controller.abort(), timeoutMs) : null;

  let response: Response;
  try {
    response = await fetch(url, {
      credentials: 'same-origin',
      headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
      signal: controller.signal,
      ...init,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') {
      throw new ApiError('The request timed out after 15 seconds. Please try again.');
    }
    throw new ApiError('Network error. Please check your connection and try again.');
  } finally {
    if (timer) clearTimeout(timer);
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      (payload as { error?: string } | null)?.error ?? `Request failed (${response.status}).`;
    throw new ApiError(message);
  }

  return payload as T;
}

function post<T>(url: string, body: unknown, timeoutMs?: number): Promise<T> {
  return request<T>(url, { method: 'POST', body: JSON.stringify(body) }, timeoutMs);
}

/* -------------------------------- auth --------------------------------- */

export const api = {
  me: () => request<{ user: AppUser | null }>('/api/auth'),

  // There is no self-registration: administrators create every account from
  // Admin panel → Staff access.
  login: (payload: { email: string; password: string }) =>
    post<{ user: AppUser }>('/api/auth', { action: 'login', ...payload }),

  logout: () => post<{ ok: true }>('/api/auth', { action: 'logout' }),

  updateName: (name: string) =>
    post<{ user: AppUser }>('/api/auth', { action: 'updateName', name }),

  changePassword: (currentPassword: string, newPassword: string) =>
    post<{ ok: true }>('/api/auth', { action: 'changePassword', currentPassword, newPassword }),

  /* ------------------------------ tickets ------------------------------ */

  tickets: () => request<{ tickets: Ticket[] }>('/api/tickets'),

  audit: (id: string) =>
    request<{ audit: AuditEntry[] }>(`/api/tickets?audit=${encodeURIComponent(id)}`),

  createTicket: (area: string, data: FormValues) =>
    post<{ ticket: Ticket }>('/api/tickets', { action: 'create', area, data }, SUBMIT_TIMEOUT_MS),

  /** Corrects an already-submitted request's field values. Administrators only. */
  editTicket: (id: string, data: FormValues) =>
    post<{ ticket: Ticket }>('/api/tickets', { action: 'edit', id, data }, SUBMIT_TIMEOUT_MS),

  updateTicket: (payload: {
    id: string;
    op: 'accept' | 'decline' | 'schedule' | 'done' | 'notes';
    declineReason?: string;
    notes?: string;
  }) => post<{ ticket: Ticket }>('/api/tickets', { action: 'update', ...payload }),

  /** Approver only: lets a request on Hold through to the team. */
  approveTicket: (id: string) =>
    post<{ ticket: Ticket }>('/api/tickets', { action: 'approve', id }),

  /** Approver only: declines a request on Hold, with a reason. */
  rejectTicket: (id: string, declineReason: string) =>
    post<{ ticket: Ticket }>('/api/tickets', { action: 'reject', id, declineReason }),

  deleteTicket: (id: string) =>
    request<{ ok: true }>(`/api/tickets?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),

  /**
   * Updates one or more progress-tracking fields (Digital Deliverables /
   * Campaign Status / Menu Images) without the notification a normal edit
   * would send — see server/routes/tickets.ts's updateTracking.
   */
  updateTracking: (id: string, data: Record<string, string>) =>
    post<{ ticket: Ticket }>('/api/tickets', { action: 'updateTracking', id, data }),

  /**
   * Manually corrects a request's status (e.g. undo an accidental Mark
   * Done). Administrators only — deliberately skips the normal workflow
   * rules (like the campaign-date gate on Done), since it exists to undo a
   * mistake those rules already let happen.
   */
  correctStatus: (id: string, status: TicketStatus) =>
    post<{ ticket: Ticket }>('/api/tickets', { action: 'correctStatus', id, status }),

  /** Marks Done or deletes several requests at once, one id at a time. */
  bulkTickets: (op: 'done' | 'delete', ids: string[]) =>
    post<BulkActionResult>('/api/tickets', { action: 'bulk', op, ids }),

  /** The CRM calculator's rates (anyone signed in may read; only an administrator saves). */
  calculator: () =>
    request<{
      settings: { rates: CalculatorRates; updatedBy: string | null; updatedAt: number | null };
    }>('/api/calculator'),

  saveCalculator: (rates: CalculatorRates) =>
    post<{
      settings: { rates: CalculatorRates; updatedBy: string | null; updatedAt: number | null };
    }>('/api/calculator', { rates }),

  /** Admin only: sends one real test email and returns the real outcome. */
  testEmail: () =>
    post<
      | { ok: true; to: string; via: string; messageId: string; recipient: string }
      | { ok: false; error: string; code?: string; recipient: string }
    >('/api/mail/test', {}, 45000),

  /** The requester's own campaign dates in a tab, for the date-spacing rule. */
  bookedDates: (area: string) =>
    request<{ dates: string[]; spacingDays: number }>(
      `/api/tickets/booked-dates?area=${encodeURIComponent(area)}`,
    ),

  /* ------------------------------- admin ------------------------------- */

  staff: () => request<{ staff: StaffMember[] }>('/api/staff'),

  saveStaff: (payload: {
    op: 'create' | 'update' | 'reset';
    email: string;
    name?: string;
    roleId?: string | null;
    isAdmin?: boolean;
  }) => post<{ ok: true }>('/api/staff', payload),

  deleteStaff: (email: string) =>
    request<{ ok: true }>(`/api/staff?email=${encodeURIComponent(email)}`, { method: 'DELETE' }),

  roles: () => request<{ roles: (Role & { protected: boolean })[] }>('/api/roles'),

  saveRole: (payload: { id?: string; name: string; permissions: Role['permissions'] }) =>
    post<{ ok: true; id: string }>('/api/roles', payload),

  deleteRole: (id: string) =>
    request<{ ok: true }>(`/api/roles?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),

  formSettings: () => request<{ settings: FormSettings }>('/api/forms'),

  saveFormSettings: (area: string, settings: FormSettings[string]) =>
    post<{ ok: true; settings: FormSettings }>('/api/forms', { area, settings }),

  /* --------------------------- notifications ---------------------------- */

  notifications: () =>
    request<{ notifications: Notification[]; unread: number }>('/api/notifications'),

  notificationsSince: (since: number) =>
    request<{ notifications: Notification[]; now: number }>(`/api/notifications?since=${since}`),

  markNotificationRead: (id: string) =>
    post<{ ok: true }>('/api/notifications', { action: 'markRead', id }),

  markAllNotificationsRead: () =>
    post<{ ok: true }>('/api/notifications', { action: 'markAllRead' }),

  /* ------------------------------- import -------------------------------- */

  importCsv: (area: string, csv: string) => post<ImportResult>('/api/import', { area, csv }),
};
