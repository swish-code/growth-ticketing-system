import {
  DEFAULT_CALCULATOR_RATES,
  parseCalculatorRates,
  type CalculatorRates,
} from '../shared/spec';
import { query } from './db';

/**
 * The CRM calculator's rates, kept in app_settings so an administrator can
 * change them without a deploy. Written only with plain UPDATE / INSERT ...
 * ON CONFLICT DO NOTHING, which both database editions understand.
 */

const KEY = 'crm-calculator';

export interface CalculatorSettings {
  rates: CalculatorRates;
  /** Who last changed the rates, when; null while they are still the defaults. */
  updatedBy: string | null;
  updatedAt: number | null;
}

interface SettingRow {
  setting_value: unknown;
  updated_at: string | number;
}

export async function loadCalculatorSettings(): Promise<CalculatorSettings> {
  const result = await query<SettingRow>(
    `SELECT setting_value, updated_at FROM app_settings WHERE setting_key = $1`,
    [KEY],
  );
  const row = result.rows[0];
  if (!row) return { rates: { ...DEFAULT_CALCULATOR_RATES }, updatedBy: null, updatedAt: null };

  // PostgreSQL hands back a parsed object, SQL Server a JSON string.
  let stored: unknown = row.setting_value;
  if (typeof stored === 'string') {
    try {
      stored = JSON.parse(stored);
    } catch {
      stored = null;
    }
  }
  const record = (stored ?? {}) as Record<string, unknown>;
  // A damaged or half-written value falls back to the defaults rather than breaking the tab.
  const rates = parseCalculatorRates(record) ?? { ...DEFAULT_CALCULATOR_RATES };
  return {
    rates,
    updatedBy: typeof record.updatedBy === 'string' ? record.updatedBy : null,
    updatedAt: Number(row.updated_at) || null,
  };
}

export async function saveCalculatorRates(rates: CalculatorRates, byEmail: string): Promise<void> {
  const now = Date.now();
  const value = JSON.stringify({ ...rates, updatedBy: byEmail });

  const updated = await query(
    `UPDATE app_settings SET setting_value = $2, updated_at = $3 WHERE setting_key = $1`,
    [KEY, value, now],
  );
  if (updated.rowCount) return;

  const inserted = await query(
    `INSERT INTO app_settings (setting_key, setting_value, updated_at)
     VALUES ($1, $2, $3)
     ON CONFLICT (setting_key) DO NOTHING`,
    [KEY, value, now],
  );
  if (inserted.rowCount) return;

  // Another request created the row between our UPDATE and INSERT: update it.
  await query(
    `UPDATE app_settings SET setting_value = $2, updated_at = $3 WHERE setting_key = $1`,
    [KEY, value, now],
  );
}
