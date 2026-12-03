import { useEffect, useState } from 'react';
import {
  DEFAULT_CALCULATOR_RATES,
  smsCustomers,
  smsTotal,
  whatsappCustomers,
  whatsappTotal,
  type CalculatorRates,
} from '../../shared/spec';
import { ApiError, api, type AppUser } from '../api';
import './calculator.css';

interface Props {
  user: AppUser;
}

const OPEN_KEY = 'growth.crmCalculatorOpen';

/** "1,250.5" / "1250.5" / "" -> a number, or null while the box is empty or not a number. */
function toNumber(text: string): number | null {
  const cleaned = text.replace(/[,\s]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const money = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 3 });
const whole = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 0 });
const rateText = (n: number) => String(Number(n.toPrecision(10)));

/**
 * The CRM tab's WhatsApp / SMS cost calculator — the team's spreadsheet as a box.
 * White boxes are typed into; grey ones are the fixed rates and the results.
 * Only an administrator can change the rates.
 */
export function MessageCalculator({ user }: Props) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(OPEN_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const [rates, setRates] = useState<CalculatorRates>(DEFAULT_CALCULATOR_RATES);
  const [meta, setMeta] = useState<{ updatedBy: string | null; updatedAt: number | null }>({
    updatedBy: null,
    updatedAt: null,
  });
  const [loadError, setLoadError] = useState('');

  // The four white boxes.
  const [waCustomers, setWaCustomers] = useState('');
  const [waAmount, setWaAmount] = useState('');
  const [smsCust, setSmsCust] = useState('');
  const [smsAmount, setSmsAmount] = useState('');

  // Admin rate editing.
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ whatsappRate: '', smsRate: '', smsCredit: '' });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .calculator()
      .then((res) => {
        if (!active) return;
        setRates(res.settings.rates);
        setMeta({ updatedBy: res.settings.updatedBy, updatedAt: res.settings.updatedAt });
      })
      .catch(() => {
        // Keep working with the sheet's own numbers rather than hiding the calculator.
        if (active) setLoadError('Could not load the saved rates — showing the standard ones.');
      });
    return () => {
      active = false;
    };
  }, []);

  function toggle() {
    const next = !open;
    setOpen(next);
    try {
      localStorage.setItem(OPEN_KEY, next ? '1' : '0');
    } catch {
      /* private window or blocked storage: it just won't be remembered */
    }
  }

  function startEdit() {
    setDraft({
      whatsappRate: rateText(rates.whatsappRate),
      smsRate: rateText(rates.smsRate),
      smsCredit: rateText(rates.smsCredit),
    });
    setSaveError('');
    setEditing(true);
  }

  async function saveRates() {
    const next = {
      whatsappRate: toNumber(draft.whatsappRate),
      smsRate: toNumber(draft.smsRate),
      smsCredit: toNumber(draft.smsCredit),
    };
    if (!next.whatsappRate || !next.smsRate || !next.smsCredit) {
      setSaveError('Every rate must be a number greater than 0.');
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      const res = await api.saveCalculator(next as CalculatorRates);
      setRates(res.settings.rates);
      setMeta({ updatedBy: res.settings.updatedBy, updatedAt: res.settings.updatedAt });
      setEditing(false);
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Could not save the rates.');
    } finally {
      setSaving(false);
    }
  }

  const waC = toNumber(waCustomers);
  const waA = toNumber(waAmount);
  const smsC = toNumber(smsCust);
  const smsA = toNumber(smsAmount);

  const smsMultiplier = rates.smsRate * rates.smsCredit;

  return (
    <section className={`calc ${open ? 'is-open' : ''}`} aria-label="Calculator">
      <header className="calc-head">
        <button type="button" className="calc-toggle" onClick={toggle} aria-expanded={open}>
          <span className="calc-title">Calculator</span>
          <span className="calc-sub">WhatsApp &amp; SMS cost</span>
          <span className="calc-chevron" aria-hidden>
            {open ? '▾' : '▸'}
          </span>
        </button>
        {open && user.isAdmin && !editing && (
          <button type="button" className="calc-edit" onClick={startEdit}>
            Edit rates
          </button>
        )}
      </header>

      {open && (
        <div className="calc-body">
          <table className="calc-table">
            <thead>
              <tr>
                <th scope="col" aria-label="Channel" />
                <th scope="col">Customers</th>
                <th scope="col">Rate</th>
                <th scope="col">Credit</th>
                <th scope="col">Total Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">WhatsApp Customers</th>
                <td>
                  <input
                    className="calc-in"
                    inputMode="decimal"
                    value={waCustomers}
                    onChange={(e) => setWaCustomers(e.target.value)}
                    aria-label="WhatsApp customers"
                    placeholder="0"
                  />
                </td>
                <td className="calc-fixed">{rateText(rates.whatsappRate)}</td>
                <td className="calc-fixed calc-dash">–</td>
                <td className="calc-fixed calc-out">{waC === null ? '' : money(whatsappTotal(waC, rates))}</td>
              </tr>
              <tr>
                <th scope="row">WhatsApp Amount</th>
                <td className="calc-fixed calc-out">{waA === null ? '' : whole(whatsappCustomers(waA, rates))}</td>
                <td className="calc-fixed">{rateText(rates.whatsappRate)}</td>
                <td className="calc-fixed calc-dash">–</td>
                <td>
                  <input
                    className="calc-in"
                    inputMode="decimal"
                    value={waAmount}
                    onChange={(e) => setWaAmount(e.target.value)}
                    aria-label="WhatsApp amount"
                    placeholder="0"
                  />
                </td>
              </tr>
              <tr className="calc-split">
                <th scope="row">SMS Customer</th>
                <td>
                  <input
                    className="calc-in"
                    inputMode="decimal"
                    value={smsCust}
                    onChange={(e) => setSmsCust(e.target.value)}
                    aria-label="SMS customers"
                    placeholder="0"
                  />
                </td>
                <td className="calc-fixed">{rateText(rates.smsRate)}</td>
                <td className="calc-fixed">{rateText(rates.smsCredit)}</td>
                <td className="calc-fixed calc-out">{smsC === null ? '' : money(smsTotal(smsC, rates))}</td>
              </tr>
              <tr>
                <th scope="row">SMS Amount</th>
                <td className="calc-fixed calc-out">
                  {smsA === null || smsMultiplier <= 0 ? '' : whole(smsCustomers(smsA, rates))}
                </td>
                <td className="calc-fixed">{rateText(rates.smsRate)}</td>
                <td className="calc-fixed">{rateText(rates.smsCredit)}</td>
                <td>
                  <input
                    className="calc-in"
                    inputMode="decimal"
                    value={smsAmount}
                    onChange={(e) => setSmsAmount(e.target.value)}
                    aria-label="SMS amount"
                    placeholder="0"
                  />
                </td>
              </tr>
            </tbody>
          </table>

          <p className="calc-note">
            Type in the white boxes. Grey boxes are fixed rates and results. Customers from an
            amount are rounded down to whole customers.
          </p>
          {loadError && <p className="calc-error">{loadError}</p>}

          {editing && (
            <div className="calc-editor">
              <strong>Edit rates</strong>
              <div className="calc-editor-grid">
                <label>
                  WhatsApp rate
                  <input
                    inputMode="decimal"
                    value={draft.whatsappRate}
                    onChange={(e) => setDraft({ ...draft, whatsappRate: e.target.value })}
                  />
                </label>
                <label>
                  SMS rate
                  <input
                    inputMode="decimal"
                    value={draft.smsRate}
                    onChange={(e) => setDraft({ ...draft, smsRate: e.target.value })}
                  />
                </label>
                <label>
                  SMS credit
                  <input
                    inputMode="decimal"
                    value={draft.smsCredit}
                    onChange={(e) => setDraft({ ...draft, smsCredit: e.target.value })}
                  />
                </label>
              </div>
              {saveError && <p className="calc-error">{saveError}</p>}
              <div className="calc-editor-actions">
                <button type="button" className="btn btn-primary" disabled={saving} onClick={saveRates}>
                  {saving ? 'Saving…' : 'Save rates'}
                </button>
                <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => setEditing(false)}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {user.isAdmin && meta.updatedBy && meta.updatedAt && !editing && (
            <p className="calc-note">
              Rates last changed by {meta.updatedBy} on {new Date(meta.updatedAt).toLocaleDateString()}.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
