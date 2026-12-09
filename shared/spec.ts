/**
 * Growth Department Ticketing System — shared specification.
 *
 * This module is imported by BOTH the Express server and the React client so
 * that field definitions, brands, statuses and permission shapes can never
 * drift apart. Everything here must stay runtime-agnostic (no node/browser
 * specific APIs).
 */

/* ------------------------------------------------------------------ */
/* Brands (spec §7)                                                    */
/* ------------------------------------------------------------------ */

export const BRANDS = [
  'Yelo! Pizza',
  'BBT',
  'Shawarma Shakir',
  'Pattie Pattie',
  'Mishmash',
  'Tabel',
  'Slice Doner',
  'Just C',
  'Chili Pepper',
  'Forevermore',
  'PEW PEW',
] as const;

export type Brand = (typeof BRANDS)[number];

/* ------------------------------------------------------------------ */
/* Field definitions (spec §6, §8–§13)                                 */
/* ------------------------------------------------------------------ */

export type FieldType = 'text' | 'textarea' | 'select' | 'multi' | 'date' | 'number' | 'url';

export interface FieldCondition {
  /** Label of the controlling field. */
  field: string;
  /** Field is visible when the controlling value is one of these. */
  values: string[];
}

export interface FieldDef {
  /** Label — also used as the storage key inside `tickets.data`. */
  label: string;
  type: FieldType;
  required: boolean;
  options?: string[];
  /** Minimum selectable date = today + N days. Applies to everyone, no admin bypass. */
  minDaysFromToday?: number;
  /** This date field must be strictly after the referenced date field. */
  mustBeAfter?: string;
  /** This date field must be on or after the referenced date field (same day allowed) — for a tab whose date range can be a single day. */
  mustBeOnOrAfter?: string;
  /** Selecting this option reveals a free-text input for a custom value. */
  customOption?: string;
  /** Conditional visibility (Menu Updates). */
  visibleWhen?: FieldCondition;
  /** Rendered full width in the form grid. */
  wide?: boolean;
}

export interface TabDef {
  id: string;
  name: string;
  /** Request-ID prefix (spec §14). */
  prefix: string;
  fields: FieldDef[];
  /** What to call a request from this tab in prose (emails). Defaults to "request". */
  entityNoun?: string;
  /** Column/label text for the assignee concept in this tab's UI. Defaults to "Assignee". */
  assigneeLabel?: string;
  /** In the LIST VIEW ONLY, show this field instead of the assignee column (e.g. "End Date") — the detail modal still shows the assignee. */
  listColumnInsteadOfAssignee?: string;
  /**
   * This tab's overall status auto-advances through an extra "Live" phase:
   * Scheduled/In progress -> Live once the campaign date (Start Date)
   * arrives, then -> Done once its End Date passes — instead of the
   * single-date Scheduled -> Done job every other tab uses.
   */
  autoLiveLifecycle?: boolean;
  /** Done doesn't need the campaign date to have arrived (Menu Issues is exempt for a different reason — no date field at all — and doesn't need this). */
  noCampaignDateGate?: boolean;
  /**
   * No "Accept & assign to me" step and no ownership lock — any team member
   * with Manage access on this tab can act on a request at any time, instead
   * of one person claiming it first. Requests start directly at "In
   * progress" (there's nothing to Accept). The assignee field/column keeps
   * showing under assigneeLabel, but it now just tracks whoever last touched
   * the request rather than who "owns" it.
   */
  noOwnershipLock?: boolean;
  /**
   * Requests in this tab are not campaigns, so one person may file several with
   * campaign dates closer than CAMPAIGN_DATE_SPACING_DAYS (e.g. Menu Updates).
   */
  noDateSpacing?: boolean;
  /**
   * Every new request in this tab starts on Hold and is only passed on after one
   * of these people (or an administrator) approves it. Until then nobody else —
   * agency accounts included — can see it or is notified about it.
   */
  approvers?: string[];
  /** Shows the WhatsApp / SMS cost calculator above the tab's requests (CRM). */
  messageCalculator?: boolean;
  /** Adds an Aggregator x Week matrix layout to the tab's calendar (Aggregator Campaign). */
  matrixCalendar?: boolean;
  /**
   * Splits the request form in two under these headings: the mandatory fields
   * first (e.g. "Marketer Inputs"), a divider, then the optional ones
   * ("Growth Input"). Which side a field lands on follows its Required setting,
   * so an administrator turning Required on or off in the form settings moves it.
   */
  formSections?: { required: string; optional: string };
}

// A single request can cover several brands, so this is a multi-select; the
// stored value is a list (see brandsFromValue for reading legacy single values).
const BRAND_FIELD: FieldDef = {
  label: 'Brand',
  type: 'multi',
  required: true,
  options: [...BRANDS],
};

/* ------------------------------------------------------------------ */
/* CRM message calculator                                               */
/*                                                                      */
/* The cost of a WhatsApp or SMS blast, in both directions: customers   */
/* -> total amount, and amount -> how many customers it covers. The     */
/* rates are fixed numbers that only an administrator can change (they  */
/* live in the database); everyone else just types the white boxes.     */
/* ------------------------------------------------------------------ */

export interface CalculatorRates {
  /** Cost of one WhatsApp message. */
  whatsappRate: number;
  /** Cost of one SMS part. */
  smsRate: number;
  /** SMS credits used per message (the Credit column). */
  smsCredit: number;
}

export const DEFAULT_CALCULATOR_RATES: CalculatorRates = {
  whatsappRate: 0.025,
  smsRate: 0.013,
  smsCredit: 1.3,
};

/** A rate is any positive, sane number; rejects NaN, zero, negatives and absurd values. */
export function isValidRate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1000;
}

export function parseCalculatorRates(raw: unknown): CalculatorRates | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!isValidRate(r.whatsappRate) || !isValidRate(r.smsRate) || !isValidRate(r.smsCredit)) return null;
  return { whatsappRate: r.whatsappRate, smsRate: r.smsRate, smsCredit: r.smsCredit };
}

// Floating point makes 0.013 * 1.3 come out a hair off, so every result is
// rounded to 6 places first; that keeps an exact answer from landing on 9999.999….
const clean = (n: number) => Number(n.toFixed(6));

export function whatsappTotal(customers: number, rates: CalculatorRates): number {
  return clean(customers * rates.whatsappRate);
}
/** How many customers an amount pays for. Whole customers only, so it rounds down. */
export function whatsappCustomers(amount: number, rates: CalculatorRates): number {
  return Math.floor(clean(amount / rates.whatsappRate));
}
export function smsTotal(customers: number, rates: CalculatorRates): number {
  return clean(customers * rates.smsRate * rates.smsCredit);
}
export function smsCustomers(amount: number, rates: CalculatorRates): number {
  return Math.floor(clean(amount / (rates.smsRate * rates.smsCredit)));
}

/**
 * Recurring weekdays for a campaign that runs over a range but only on some days
 * of the week (e.g. every Tuesday and Wednesday for a month): one request instead
 * of one per week. Optional; left empty it means every day between Start and End.
 * Listed the way the team counts the week, starting on Saturday.
 */
export const REPEAT_DAY_OPTIONS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
export const REPEAT_ON_LABEL = 'Repeat On';
const REPEAT_ON_FIELD: FieldDef = {
  label: REPEAT_ON_LABEL,
  type: 'multi',
  required: false,
  options: [...REPEAT_DAY_OPTIONS],
};

/** A copy of `fields` with `field` placed right after the one labelled `label`. */
function insertAfter(fields: FieldDef[], label: string, field: FieldDef): FieldDef[] {
  const at = fields.findIndex((f) => f.label === label);
  return [...fields.slice(0, at + 1), field, ...fields.slice(at + 1)];
}

const CHANNELS = ['Talabat', 'Keeta', 'Ordable', 'Deliveroo', 'Snoonu', 'V-thru', 'Jahez'];

/** Fields 1–9 shared by CRM and Digital Ads (spec §8, §9). */
function campaignBaseFields(minDays: number): FieldDef[] {
  return [
    BRAND_FIELD,
    { label: 'Campaign Name', type: 'text', required: true },
    { label: 'Campaign Date', type: 'date', required: true, minDaysFromToday: minDays },
    {
      label: 'Campaign Purpose',
      type: 'multi',
      required: true,
      options: ['Awareness', 'Offer', 'NPL'],
    },
    { label: 'CAPTION IN EN', type: 'textarea', required: false, wide: true },
    { label: 'CAPTION IN AR', type: 'textarea', required: false, wide: true },
    // PEW PEW is one of our own brands/channels, not a delivery aggregator, so it is
    // added here only — the Aggregator list in Aggregator Campaign stays CHANNELS as is.
    { label: 'Targeted Channel', type: 'select', required: true, options: [...CHANNELS, 'PEW PEW'] },
    { label: 'Visual Link', type: 'url', required: true },
    { label: 'Additional Notes', type: 'textarea', required: false, wide: true },
  ];
}

export const TABS: TabDef[] = [
  /* --------------------------------- CRM (§8) -------------------------------- */
  // The id stays 'crm-whatsapp' (it keys every existing request, permission and
  // counter); only the name shown to people changed, since the tab now covers SMS too.
  {
    id: 'crm-whatsapp',
    name: 'CRM',
    prefix: 'CW',
    messageCalculator: true,
    fields: [
      ...insertAfter(campaignBaseFields(3), 'Campaign Name', {
        label: 'Message Channel',
        type: 'select',
        required: true,
        options: ['WhatsApp', 'SMS'],
      }),
      {
        label: 'Targeted Customers',
        type: 'multi',
        required: true,
        options: [
          'Top Spenders',
          'Champions',
          'Value Seekers',
          'High Frequent Customers',
          'Other customer group',
        ],
        customOption: 'Other customer group',
      },
      { label: 'Targeted Number Of Customers', type: 'number', required: true },
    ],
  },

  /* ---------------------------- Digital Ads (§9) ---------------------------- */
  {
    id: 'digital-ads',
    name: 'Digital Ads',
    prefix: 'DA',
    formSections: { required: 'Marketer Inputs', optional: 'Growth Input' },
    approvers: ['salma@swishhh.net'],
    fields: [
      // An ad can run over a range, so End Date sits right after Campaign Date
      // (it also makes the ad a bar across its days on the calendar).
      ...insertAfter(
        insertAfter(campaignBaseFields(3), 'Campaign Date', {
          label: 'End Date',
          type: 'date',
          required: false,
          mustBeOnOrAfter: 'Campaign Date',
        }),
        'End Date',
        REPEAT_ON_FIELD,
      ),
      {
        label: 'CAMPAIGN OBJECTIVE',
        type: 'multi',
        required: true,
        options: [
          'SALES CAMPAIGN',
          'TRAFFIC',
          'VIDEO VIEW',
          'AWARENESS',
          'ENGAGEMENT',
          'TIKTOK TOP VIEW',
          'Custom objective',
        ],
        customOption: 'Custom objective',
      },
      { label: 'Campaign goal', type: 'text', required: false },
      { label: 'Destination URL', type: 'url', required: true },
      { label: 'BUDGET', type: 'number', required: true },
    ],
  },

  /* ---------------------------- Influencer (§10) ---------------------------- */
  {
    id: 'influencer',
    name: 'Influencer',
    prefix: 'IN',
    fields: [
      BRAND_FIELD,
      { label: 'Campaign Name', type: 'text', required: true },
      { label: 'Campaign Date', type: 'date', required: true, minDaysFromToday: 7 },
      { label: 'Budget', type: 'number', required: true },
      {
        label: 'Type Of Influencer',
        type: 'multi',
        required: true,
        options: ['Micro', 'Macro', 'Custom influencer type'],
        customOption: 'Custom influencer type',
      },
      {
        label: 'Platform',
        type: 'multi',
        required: true,
        options: ['Instagram', 'Snapchat', 'Facebook', 'TikTok', 'Custom platform'],
        customOption: 'Custom platform',
      },
      {
        label: 'Channel',
        type: 'multi',
        required: true,
        options: ['Post', 'Reel', 'Story', 'Collaboration'],
      },
      {
        label: 'Campaign Introduction (Tell Us About The Campaign)',
        type: 'textarea',
        required: true,
        wide: true,
      },
      { label: 'Objective', type: 'textarea', required: true, wide: true },
      { label: 'Target Audience', type: 'textarea', required: true, wide: true },
      { label: 'Product Influencers To Receive', type: 'textarea', required: true, wide: true },
      { label: 'Key Message', type: 'textarea', required: true, wide: true },
      { label: 'Secondary Message (If Available)', type: 'textarea', required: false, wide: true },
      {
        label: 'Suggested Talking Points / Lines For Creators ARABIC',
        type: 'textarea',
        required: true,
        wide: true,
      },
      {
        label: 'Suggested Talking Points / Lines For Creators ENGLISH',
        type: 'textarea',
        required: true,
        wide: true,
      },
      { label: 'Additional Notes', type: 'textarea', required: false, wide: true },
    ],
  },

  /* --------------------------- Menu Updates (§11) --------------------------- */
  {
    id: 'menu-updates',
    name: 'Menu Updates',
    prefix: 'MU',
    noDateSpacing: true,
    fields: [
      BRAND_FIELD,
      { label: 'Start Date', type: 'date', required: true, minDaysFromToday: 5 },
      { label: 'End Date', type: 'date', required: false, mustBeAfter: 'Start Date' },
      {
        label: 'Aggregator',
        type: 'multi',
        required: true,
        options: ['Talabat', 'Keeta', 'Deliveroo', 'Jahez', 'V-thru', 'Ordable', 'Snoonu'],
      },
      { label: 'MasterSheet Updated', type: 'select', required: true, options: ['Yes', 'No'] },
      { label: 'MasterSheet Link Updates', type: 'url', required: true },
      {
        label: 'Item Activity',
        type: 'select',
        required: true,
        options: [
          'New Product Launch',
          'New Product Offer',
          'New Campaign (MULTIPLE PRODUCTS ONLY)',
          'New Modifier Option',
          'Edit Current Item',
          'Remove / Delete Item',
        ],
      },
      {
        label: 'Item Name',
        type: 'text',
        required: true,
        visibleWhen: {
          field: 'Item Activity',
          values: [
            'New Product Launch',
            'New Product Offer',
            'Edit Current Item',
            'New Modifier Option',
          ],
        },
      },
      {
        label: 'Category Name',
        type: 'text',
        required: true,
        visibleWhen: {
          field: 'Item Activity',
          values: ['New Product Launch', 'New Product Offer'],
        },
      },
      {
        label: 'Category Order',
        type: 'number',
        required: true,
        visibleWhen: {
          field: 'Item Activity',
          values: ['New Product Launch', 'New Product Offer'],
        },
      },
      {
        label: 'Single Or Multiple Item Edit',
        type: 'select',
        required: true,
        options: ['Single', 'Multiple (Bulk)'],
        visibleWhen: { field: 'Item Activity', values: ['Edit Current Item'] },
      },
      {
        label: 'Type Of Edit',
        type: 'select',
        required: true,
        options: ['Product Name', 'Modifier Name', 'Description', 'Price', 'Category'],
        visibleWhen: { field: 'Item Activity', values: ['Edit Current Item'] },
      },
      {
        label: 'Modifier Group Name',
        type: 'text',
        required: true,
        visibleWhen: { field: 'Item Activity', values: ['New Modifier Option'] },
      },
      {
        label: 'Modifier Name',
        type: 'text',
        required: true,
        visibleWhen: { field: 'Item Activity', values: ['New Modifier Option'] },
      },
      {
        label: 'Remove / Delete Activity',
        type: 'select',
        required: true,
        options: ['Product', 'Modifier', 'Category'],
        visibleWhen: { field: 'Item Activity', values: ['Remove / Delete Item'] },
      },
      {
        label: 'Remove / Delete Name',
        type: 'text',
        required: true,
        visibleWhen: { field: 'Item Activity', values: ['Remove / Delete Item'] },
      },
      {
        label: 'Old Info',
        type: 'textarea',
        required: true,
        wide: true,
        visibleWhen: {
          field: 'Type Of Edit',
          values: ['Product Name', 'Modifier Name', 'Description', 'Category'],
        },
      },
      {
        label: 'New Info',
        type: 'textarea',
        required: true,
        wide: true,
        visibleWhen: {
          field: 'Type Of Edit',
          values: ['Product Name', 'Modifier Name', 'Description', 'Category'],
        },
      },
      {
        label: 'Old Price',
        type: 'number',
        required: true,
        visibleWhen: { field: 'Type Of Edit', values: ['Price'] },
      },
      {
        label: 'New Price',
        type: 'number',
        required: true,
        visibleWhen: { field: 'Type Of Edit', values: ['Price'] },
      },
      {
        label: 'Campaign Name',
        type: 'text',
        required: true,
        visibleWhen: {
          field: 'Item Activity',
          values: ['New Campaign (MULTIPLE PRODUCTS ONLY)'],
        },
      },
      {
        label: 'Number Of Products',
        type: 'number',
        required: true,
        visibleWhen: {
          field: 'Item Activity',
          values: ['New Campaign (MULTIPLE PRODUCTS ONLY)'],
        },
      },
      {
        label: 'Products Details',
        type: 'textarea',
        required: true,
        wide: true,
        visibleWhen: {
          field: 'Item Activity',
          values: ['New Campaign (MULTIPLE PRODUCTS ONLY)'],
        },
      },
    ],
  },

  /* ---------------------------- Menu Issues (§12) --------------------------- */
  {
    id: 'menu-issues',
    name: 'Menu Issues',
    prefix: 'MI',
    fields: [
      BRAND_FIELD,
      { label: 'Issue', type: 'select', required: true, options: ['Product', 'Modifier', 'Category'] },
      { label: 'Priority', type: 'select', required: true, options: ['Low', 'Medium', 'High'] },
      { label: 'Issue type', type: 'textarea', required: true, wide: true },
      {
        label: 'Aggregator',
        type: 'select',
        required: true,
        options: [
          'All Aggregator',
          'Talabat',
          'Keeta',
          'Ordable',
          'Deliveroo',
          'Snoonu',
          'V-thru',
          'Jahez',
        ],
      },
    ],
  },

  /* ------------------------ External Activities (§13) ----------------------- */
  {
    id: 'external-activities',
    name: 'External Activities',
    prefix: 'EA',
    fields: [
      BRAND_FIELD,
      {
        label: 'Activity',
        type: 'select',
        required: true,
        options: ['Cinema', 'Buses', 'Screens', 'Outdoor'],
      },
      { label: 'Start Date', type: 'date', required: true, minDaysFromToday: 7 },
      { label: 'End Date', type: 'date', required: true, mustBeAfter: 'Start Date' },
      REPEAT_ON_FIELD,
      { label: 'Campaign', type: 'text', required: true },
      { label: 'Company', type: 'text', required: true },
      { label: 'Budget', type: 'number', required: true },
      { label: 'Notes', type: 'textarea', required: false, wide: true },
    ],
  },

  /* ------------------------- Aggregator Campaign ----------------------- */
  {
    id: 'aggregator-campaign',
    name: 'Aggregator Campaign',
    prefix: 'AC',
    fields: [
      BRAND_FIELD,
      {
        label: 'Aggregator',
        type: 'multi',
        required: true,
        options: [...CHANNELS, 'All Aggregators'],
      },
      { label: 'Campaign', type: 'text', required: true },
      // No minimum lead time and same-day End Date allowed — unlike the
      // other tabs' forward-looking requests, this one also tracks
      // campaigns that already started (or are a single day).
      { label: 'Start Date', type: 'date', required: true },
      { label: 'End Date', type: 'date', required: true, mustBeOnOrAfter: 'Start Date' },
      REPEAT_ON_FIELD,
      {
        label: 'Digital Deliverables',
        type: 'select',
        required: true,
        options: ['Not Started', 'In Progress', 'Received', 'Approved', 'Live', 'N/A'],
      },
      {
        label: 'Campaign Status',
        type: 'select',
        required: true,
        options: ['Confirmed', 'On Hold', 'Cancelled', 'In Progress', 'Live'],
      },
      {
        label: 'Menu Images',
        type: 'select',
        required: true,
        options: ['Confirmed', 'On Hold', 'Cancelled', 'In Progress', 'Live'],
      },
      { label: 'Co-fund Details', type: 'textarea', required: false, wide: true },
      { label: 'Notes', type: 'textarea', required: false, wide: true },
    ],
    entityNoun: 'campaign',
    assigneeLabel: 'Handled by',
    noCampaignDateGate: true,
    listColumnInsteadOfAssignee: 'End Date',
    autoLiveLifecycle: true,
    noOwnershipLock: true,
    // A tracker for many campaigns that often start together: no 3-day spacing between them.
    noDateSpacing: true,
    matrixCalendar: true,
  },
];

export const TAB_IDS = TABS.map((t) => t.id);

export function getTab(area: string): TabDef | undefined {
  return TABS.find((t) => t.id === area);
}

export function tabName(area: string): string {
  return getTab(area)?.name ?? area;
}

/** What to call a request from this tab in prose — "request" unless the tab says otherwise. */
export function entityNounFor(tab: TabDef | undefined): string {
  return tab?.entityNoun ?? 'request';
}

/** Column/label text for the assignee concept — "Assignee" unless the tab says otherwise. */
export function assigneeLabelFor(tab: TabDef | undefined): string {
  return tab?.assigneeLabel ?? 'Assignee';
}

/** Menu Issues is the only tab without campaign-date / schedule handling (§12.1). */
export const MENU_ISSUES = 'menu-issues';

/* ------------------------------------------------------------------ */
/* Conditional visibility (spec §11.2 / §6.2)                          */
/* ------------------------------------------------------------------ */

export type FormValues = Record<string, unknown>;

function valueMatches(value: unknown, allowed: string[]): boolean {
  if (Array.isArray(value)) return value.some((v) => allowed.includes(String(v)));
  return allowed.includes(String(value ?? ''));
}

/**
 * A field is visible when its own condition matches AND the field it depends
 * on is itself visible (conditions chain, e.g. Old Price → Type Of Edit →
 * Item Activity).
 */
export function isFieldVisible(tab: TabDef, field: FieldDef, values: FormValues): boolean {
  const condition = field.visibleWhen;
  if (!condition) return true;
  const parent = tab.fields.find((f) => f.label === condition.field);
  if (parent && !isFieldVisible(tab, parent, values)) return false;
  return valueMatches(values[condition.field], condition.values);
}

/* ------------------------------------------------------------------ */
/* Form settings overrides (spec §20.4)                                */
/* ------------------------------------------------------------------ */

export interface FieldSetting {
  enabled: boolean;
  required: boolean;
}

export type AreaFormSettings = Record<string, FieldSetting>;
export type FormSettings = Record<string, AreaFormSettings>;

export function fieldSetting(
  settings: FormSettings | undefined,
  area: string,
  field: FieldDef,
): FieldSetting {
  const override = settings?.[area]?.[field.label];
  return {
    enabled: override?.enabled ?? true,
    required: override?.required ?? field.required,
  };
}

/* ------------------------------------------------------------------ */
/* Title & campaign date derivation (spec §6.6, §6.7)                  */
/* ------------------------------------------------------------------ */

const TITLE_ORDER = [
  'Campaign Name',
  'Update title',
  'Item Name',
  'Item Activity',
  'Issue type',
  'Campaign',
];

export const CAMPAIGN_DATE_ORDER = ['Campaign Date', 'Effective date', 'Start Date'];

/**
 * The date field a tab's calendar and "create for this day" actions target.
 * Menu Issues has none — it has no forward-looking date field at all.
 */
export function primaryDateField(tab: TabDef): FieldDef | undefined {
  for (const key of CAMPAIGN_DATE_ORDER) {
    const field = tab.fields.find((f) => f.label === key);
    if (field) return field;
  }
  return undefined;
}

/**
 * Earliest day that can be targeted by the tab's primary date field. No
 * admin bypass — the minimum lead time applies to everyone, shared by the
 * calendar's day-locking, the request form's date picker, and server-side
 * validation so the three can't drift apart.
 */
export function minLeadDaysFor(tab: TabDef): number {
  return primaryDateField(tab)?.minDaysFromToday ?? 0;
}

/** Earliest selectable date (YYYY-MM-DD) for a field with a minDaysFromToday rule. */
export function earliestDateFor(
  field: Pick<FieldDef, 'minDaysFromToday'>,
  now = Date.now(),
): string | undefined {
  return field.minDaysFromToday === undefined ? undefined : addDaysKey(field.minDaysFromToday, now);
}

function firstFilled(values: FormValues, keys: string[]): string | null {
  for (const key of keys) {
    const raw = values[key];
    const value = Array.isArray(raw) ? raw.join(', ') : raw;
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return null;
}

export function deriveTitle(values: FormValues): string {
  return firstFilled(values, TITLE_ORDER) ?? 'Untitled request';
}

export function deriveCampaignDate(values: FormValues, today: string): string {
  return firstFilled(values, CAMPAIGN_DATE_ORDER) ?? today;
}

/* ------------------------------------------------------------------ */
/* CSV export / import columns                                         */
/*                                                                      */
/* One definition for both directions — export, the downloadable       */
/* import template, and server-side import parsing all call this, so   */
/* the three can never list different columns.                        */
/* ------------------------------------------------------------------ */

export const CSV_META_COLUMNS = [
  'Request ID',
  'Tab',
  'Submitted date',
  'Submitted time',
  'Requested by',
  'Requester email',
  'Status',
  'Assignee',
  'Staff notes',
] as const;

export function csvColumnsFor(tab: TabDef): string[] {
  return [...CSV_META_COLUMNS, ...tab.fields.map((f) => f.label)];
}

export interface ImportRowError {
  row: number;
  message: string;
}

export interface ImportResult {
  inserted: number;
  errors: ImportRowError[];
}

/* ------------------------------------------------------------------ */
/* Workflow (spec §15)                                                 */
/* ------------------------------------------------------------------ */

// "Live" only ever occurs on a tab with TabDef.autoLiveLifecycle (Aggregator
// Campaign) — see processCampaignLifecycle() in server/tickets.ts. Every
// other tab's tickets never reach it.
// "Hold" only occurs on a tab with TabDef.approvers: a new request waits there
// until an approver approves (-> New), edits it, or declines it.
export type TicketStatus = 'Hold' | 'New' | 'In progress' | 'Declined' | 'Scheduled' | 'Live' | 'Done';

export const STATUSES: TicketStatus[] = ['Hold', 'New', 'In progress', 'Declined', 'Scheduled', 'Live', 'Done'];

/** Statuses that no longer need staff action. */
export const CLOSED_STATUSES: TicketStatus[] = ['Declined', 'Scheduled', 'Done'];

export interface BulkActionFailure {
  id: string;
  reason: string;
}

/** Result of a bulk "done" or "delete" — each id is applied independently. */
export interface BulkActionResult {
  succeeded: string[];
  failed: BulkActionFailure[];
}

export function isClosed(status: string): boolean {
  return CLOSED_STATUSES.includes(status as TicketStatus);
}

/* ------------------------------------------------------------------ */
/* SLA (spec §16)                                                      */
/* ------------------------------------------------------------------ */

export const ACCEPTANCE_SLA_MS = 24 * 60 * 60 * 1000;

/** Menu Issues response targets in milliseconds, keyed by priority. */
export const PRIORITY_TARGET_MS: Record<string, number> = {
  High: 1 * 60 * 60 * 1000,
  Medium: 2 * 60 * 60 * 1000,
  Low: 3 * 60 * 60 * 1000,
};

export function priorityTargetMs(priority: string | undefined): number | null {
  if (!priority) return null;
  return PRIORITY_TARGET_MS[priority] ?? null;
}

/* ------------------------------------------------------------------ */
/* Campaign-date spacing                                                */
/*                                                                      */
/* There is no limit on WHEN an employee may submit — they can file     */
/* several requests in the same tab on the same day. What is limited is */
/* the campaign dates of their own requests in that tab: any two must   */
/* be at least CAMPAIGN_DATE_SPACING_DAYS apart (a Declined request     */
/* never runs, so it doesn't count). Administrators bypass this; the    */
/* per-field minimum lead time has no admin bypass. Tabs with no date   */
/* field (Menu Issues) have nothing to space.                           */
/* ------------------------------------------------------------------ */

export const CAMPAIGN_DATE_SPACING_DAYS = 3;

function dayNumber(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / (24 * 60 * 60 * 1000));
}

/** The existing campaign date that is too close to `date`, or null when it's fine. */
export function campaignDateSpacingConflict(
  date: string,
  existingDates: string[],
  spacingDays = CAMPAIGN_DATE_SPACING_DAYS,
): string | null {
  const target = dayNumber(date);
  if (Number.isNaN(target)) return null;
  for (const other of existingDates) {
    const gap = Math.abs(dayNumber(other) - target);
    if (gap < spacingDays) return other;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Processing time (spec-requested: created → completed timestamp)     */
/* ------------------------------------------------------------------ */

export function processingTimeMs(
  ticket: Pick<Ticket, 'createdAt' | 'completedAt'>,
): number | null {
  return ticket.completedAt ? ticket.completedAt - ticket.createdAt : null;
}

/* ------------------------------------------------------------------ */
/* Permissions (spec §5)                                               */
/* ------------------------------------------------------------------ */

export type TabAccess = 'none' | 'view' | 'manage';

export interface RolePermissions {
  /** area id → access level. Missing entries mean 'none'. */
  tabs: Record<string, TabAccess>;
  /** Selected brands. An EMPTY list means all brands (spec §5.4). */
  brands: string[];
  forms: boolean;
  submissions: boolean;
}

export interface Role {
  id: string;
  name: string;
  permissions: RolePermissions;
  createdAt: number;
}

export const ADMIN_ROLE_ID = 'admin';
export const OWNER_EMAIL = 'phelo@swishhh.net';

export function emptyPermissions(): RolePermissions {
  const tabs: Record<string, TabAccess> = {};
  for (const id of TAB_IDS) tabs[id] = 'none';
  return { tabs, brands: [], forms: false, submissions: false };
}

export function adminPermissions(): RolePermissions {
  const tabs: Record<string, TabAccess> = {};
  for (const id of TAB_IDS) tabs[id] = 'manage';
  return { tabs, brands: [], forms: true, submissions: true };
}

export function normalizePermissions(raw: unknown): RolePermissions {
  const base = emptyPermissions();
  if (!raw || typeof raw !== 'object') return base;
  const input = raw as Partial<RolePermissions>;
  const tabs: Record<string, TabAccess> = {};
  for (const id of TAB_IDS) {
    const value = input.tabs?.[id];
    tabs[id] = value === 'view' || value === 'manage' ? value : 'none';
  }
  return {
    tabs,
    brands: Array.isArray(input.brands) ? input.brands.filter((b) => BRANDS.includes(b as Brand)) : [],
    forms: Boolean(input.forms),
    submissions: Boolean(input.submissions),
  };
}

export interface Viewer {
  email: string;
  name: string;
  isAdmin: boolean;
  permissions: RolePermissions;
  roleId: string | null;
  roleName: string | null;
  brands: string[];
}

export function tabAccess(viewer: Viewer, area: string): TabAccess {
  if (viewer.isAdmin) return 'manage';
  return viewer.permissions.tabs[area] ?? 'none';
}

export function canManage(viewer: Viewer, area: string): boolean {
  return tabAccess(viewer, area) === 'manage';
}

/** Brands the viewer may pick from. An empty role brand list means all. */
export function allowedBrands(viewer: Viewer): string[] {
  if (viewer.isAdmin) return [...BRANDS];
  if (!viewer.permissions.brands.length) return [...BRANDS];
  return viewer.permissions.brands;
}

export function canUseBrand(viewer: Viewer, brand: string): boolean {
  return allowedBrands(viewer).includes(brand);
}

/** Creating a request needs access to EVERY brand it names. */
export function canUseAllBrands(viewer: Viewer, brands: string[]): boolean {
  return brands.length > 0 && brands.every((brand) => canUseBrand(viewer, brand));
}

/** Seeing or working on a request needs access to AT LEAST ONE of its brands. */
export function canUseAnyBrand(viewer: Viewer, brands: string[]): boolean {
  return brands.some((brand) => canUseBrand(viewer, brand));
}

/**
 * The brands a stored Brand value names. New requests store a list; older
 * ones stored a single string, so both shapes are accepted.
 */
export function brandsFromValue(value: unknown): string[] {
  const list = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
  return list.map((v) => String(v).trim()).filter(Boolean);
}

/** Display form of a request's brands, also kept in the tickets.brand column. */
export function formatBrands(brands: string[]): string {
  return brands.join(', ');
}

export function hasFormAccess(viewer: Viewer): boolean {
  return viewer.isAdmin || viewer.permissions.forms;
}

export function hasSubmissionAccess(viewer: Viewer): boolean {
  return viewer.isAdmin || viewer.permissions.submissions;
}

/** Tabs shown in the sidebar (spec §3.3). */
export function visibleTabs(viewer: Viewer): TabDef[] {
  if (viewer.isAdmin) return TABS;
  if (!viewer.permissions.forms && !viewer.permissions.submissions) return [];
  return TABS.filter((t) => tabAccess(viewer, t.id) !== 'none');
}

/** My Tasks requires Submission access + Manage on at least one tab (spec §3.2). */
export function canSeeMyTasks(viewer: Viewer): boolean {
  if (viewer.isAdmin) return true;
  if (!viewer.permissions.submissions) return false;
  return TAB_IDS.some((id) => viewer.permissions.tabs[id] === 'manage');
}

export function canSeeDashboard(viewer: Viewer): boolean {
  return hasSubmissionAccess(viewer);
}

/* ------------------------------------------------------------------ */
/* Ticket shape                                                        */
/* ------------------------------------------------------------------ */

export interface Ticket {
  id: string;
  area: string;
  /** Display string of every brand on the request, e.g. "Mishmash, PEW PEW". */
  brand: string;
  /** The same brands as a list — use this for filtering and permissions. */
  brands: string[];
  title: string;
  campaignDate: string;
  status: TicketStatus;
  ownerEmail: string | null;
  requesterEmail: string;
  requesterName: string;
  data: FormValues;
  notes: string;
  declineReason: string;
  createdAt: number;
  acceptedAt: number | null;
  completedAt: number | null;
  /** When an approver let the request through (tabs with approvers only), else null. */
  approvedAt: number | null;
}

/* ------------------------------------------------------------------ */
/* Approval (TabDef.approvers)                                         */
/* ------------------------------------------------------------------ */

export function approversFor(area: string): string[] {
  return getTab(area)?.approvers ?? [];
}

/** Approvers named on the tab, plus administrators — who can always step in. */
export function isApproverFor(viewer: Pick<Viewer, 'email' | 'isAdmin'>, area: string): boolean {
  const approvers = approversFor(area);
  return approvers.length > 0 && (viewer.isAdmin || approvers.includes(viewer.email.toLowerCase()));
}

/**
 * Before approval a request is visible only to whoever submitted it, the
 * approvers and administrators. Once approved it follows the normal rules.
 */
export function isHiddenUntilApproved(
  viewer: Pick<Viewer, 'email' | 'isAdmin'>,
  ticket: Pick<Ticket, 'area' | 'approvedAt' | 'requesterEmail'>,
): boolean {
  if (!approversFor(ticket.area).length) return false;
  if (ticket.approvedAt !== null) return false;
  if (viewer.email.toLowerCase() === ticket.requesterEmail.toLowerCase()) return false;
  return !isApproverFor(viewer, ticket.area);
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Every day (YYYY-MM-DD, inclusive) a ticket's campaign covers on the
 * calendar. Most tickets are a single day — their own campaign date. A
 * ticket whose tab has an "End Date" field (Menu Updates, External
 * Activities, Aggregator Campaign) spans every day from its campaign date
 * (= Start Date, see CAMPAIGN_DATE_ORDER) through that End Date, so it keeps
 * showing up on the calendar for the whole run instead of just the first day.
 */
export function ticketDateSpan(ticket: Pick<Ticket, 'campaignDate' | 'data'>): string[] {
  const start = ticket.campaignDate;
  const endRaw = ticket.data['End Date'];
  const repeat = repeatDaysOf(ticket.data);
  if (typeof endRaw !== 'string' || !DATE_KEY_RE.test(endRaw) || endRaw <= start) {
    return onRepeatDays([start], repeat);
  }

  const days: string[] = [];
  const cursor = new Date(`${start}T00:00:00`);
  const end = new Date(`${endRaw}T00:00:00`);
  // A guard against a malformed/absurd End Date turning this into a
  // near-infinite loop — no real campaign runs longer than a year.
  for (let i = 0; i < 366 && cursor <= end; i++) {
    days.push(toDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return onRepeatDays(days, repeat);
}

const WEEKDAY_BY_JS_INDEX = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function weekdayName(dateKey: string): string {
  return WEEKDAY_BY_JS_INDEX[new Date(`${dateKey}T00:00:00`).getDay()];
}

/** The weekdays picked in "Repeat On" (only known day names), or [] meaning every day. */
function repeatDaysOf(data: FormValues): string[] {
  const picked = data[REPEAT_ON_LABEL];
  return Array.isArray(picked) ? picked.map(String).filter((d) => REPEAT_DAY_OPTIONS.includes(d)) : [];
}

function onRepeatDays(days: string[], repeat: string[]): string[] {
  return repeat.length ? days.filter((day) => repeat.includes(weekdayName(day))) : days;
}

/** `dateKey` moved by a number of days (negative goes back). */
export function shiftDateKey(dateKey: string, days: number): string {
  const moved = new Date(`${dateKey}T00:00:00`);
  moved.setDate(moved.getDate() + days);
  return toDateKey(moved);
}

export interface AuditEntry {
  id: string;
  ticketId: string;
  action: string;
  actorName: string;
  actorEmail: string;
  details: Record<string, unknown>;
  createdAt: number;
}

/**
 * Notification Center row (spec: personalized notifications, persisted per
 * recipient so they survive being logged out — replaces the old global,
 * ephemeral ActivityEvent feed).
 */
export interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  ticketId: string | null;
  area: string | null;
  readAt: number | null;
  createdAt: number;
}

export interface StaffMember {
  email: string;
  name: string;
  roleId: string | null;
  isAdmin: boolean;
  mustSetPassword: boolean;
  hasAccount: boolean;
  createdAt: number;
}

/* ------------------------------------------------------------------ */
/* Date helpers — all dates are stored as YYYY-MM-DD (spec §25)        */
/* ------------------------------------------------------------------ */

export function toDateKey(value: Date | number): string {
  const date = typeof value === 'number' ? new Date(value) : value;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayKey(now = Date.now()): string {
  return toDateKey(now);
}

export function addDaysKey(days: number, now = Date.now()): string {
  return toDateKey(now + days * 24 * 60 * 60 * 1000);
}

/** Campaign date has arrived when it is on or before today. */
export function dateReached(campaignDate: string, now = Date.now()): boolean {
  return campaignDate <= todayKey(now);
}

/* ------------------------------------------------------------------ */
/* Done / Schedule guards (spec §15.5, §15.6)                          */
/*                                                                      */
/* Shared by client and server so they can never disagree about when   */
/* Done becomes available — a ticket CANNOT be marked Done before its  */
/* campaign date, for anyone, administrators included. Only Menu       */
/* Issues (which has no campaign date at all) is exempt. Before the    */
/* date, the only closing action available is Scheduled. A tab can opt */
/* out of the gate entirely via TabDef.noCampaignDateGate (Aggregator  */
/* Campaign — a tracker that's fine being closed out any time).        */
/* ------------------------------------------------------------------ */

export function canMarkDone(ticket: Pick<Ticket, 'area' | 'campaignDate'>, now = Date.now()): boolean {
  if (ticket.area === MENU_ISSUES) return true;
  if (getTab(ticket.area)?.noCampaignDateGate) return true;
  return dateReached(ticket.campaignDate, now);
}

/** Scheduled applies only to non-Menu-Issue requests before the campaign date. */
export function canSchedule(ticket: Pick<Ticket, 'area' | 'campaignDate'>, now = Date.now()): boolean {
  if (ticket.area === MENU_ISSUES) return false;
  return !dateReached(ticket.campaignDate, now);
}

/* ------------------------------------------------------------------ */
/* Aggregator Campaign — inline progress tracking (§ tracking fields)  */
/*                                                                      */
/* Digital Deliverables / Campaign Status / Menu Images are ordinary   */
/* submitted fields, but staff update them repeatedly as work          */
/* progresses (not once at submission), so they get their own quiet,   */
/* audited-but-not-notified update path instead of going through the   */
/* full "Edit request" flow. Once every one of them reaches its        */
/* "complete" value, the request's own status auto-advances — see      */
/* trackingFieldsComplete() and its server-side caller.                */
/* ------------------------------------------------------------------ */

/** Field label -> the value(s) that count as "done" for that field. */
export const TRACKING_FIELD_COMPLETE: Record<string, string[]> = {
  'Digital Deliverables': ['Live', 'N/A'],
  'Campaign Status': ['Live'],
  'Menu Images': ['Live'],
};

export const TRACKING_FIELDS = Object.keys(TRACKING_FIELD_COMPLETE);

/** True only for a tab that actually has all the tracking fields (Aggregator Campaign today). */
export function hasTrackingFields(tab: TabDef): boolean {
  return TRACKING_FIELDS.every((label) => tab.fields.some((f) => f.label === label));
}

/** Every tracking field is at its "complete" value. */
export function trackingFieldsComplete(tab: TabDef, data: FormValues): boolean {
  if (!hasTrackingFields(tab)) return false;
  return TRACKING_FIELDS.every((label) => TRACKING_FIELD_COMPLETE[label].includes(String(data[label] ?? '')));
}

/** "2026-08-23 10:35" — locale-independent, used in server error messages. */
export function formatDateTimeIso(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${mo}-${da} ${h}:${mi}`;
}
