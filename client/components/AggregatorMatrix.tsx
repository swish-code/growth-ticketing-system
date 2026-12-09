import { useMemo, useState } from 'react';
import { todayKey, ticketDateSpan, type Ticket } from '../../shared/spec';
import { IconChevronLeft, IconChevronRight } from './Icons';
import './matrix.css';

/** Excel-style weeks: 1-7, 8-14, 15-21 and 22 to the end of the month. */
const WEEKS_PER_MONTH = 4;
const SPANS = [
  { months: 3, label: '3 months' },
  { months: 6, label: '6 months' },
  { months: 12, label: '12 months' },
];
const ALL = 'All Aggregators';

interface Props {
  tickets: Ticket[];
  /** The aggregators, one row each. */
  rows: string[];
  onOpen: (ticket: Ticket) => void;
}

interface CellGroup {
  /** First and last week column (0-based) this block covers. */
  from: number;
  to: number;
  tickets: Ticket[];
}

const STATUS_CLASS: Record<string, string> = {
  Hold: 'chip-status-hold',
  New: 'chip-status-new',
  'In progress': 'chip-status-progress',
  Scheduled: 'chip-status-scheduled',
  Live: 'chip-status-live',
  Done: 'chip-status-done',
  Declined: 'chip-status-declined',
};

function aggregatorsOf(ticket: Ticket): string[] {
  const raw = ticket.data['Aggregator'];
  if (Array.isArray(raw)) return raw.map(String);
  return raw ? [String(raw)] : [];
}

/**
 * Aggregator x Week matrix: one row per aggregator, columns grouped by month
 * with four weeks each. A cell lists the campaigns running that week; when the
 * same campaigns carry on across consecutive weeks the cell is merged into one
 * wide block, the way the planning sheet does it.
 */
export function AggregatorMatrix({ tickets, rows, onOpen }: Props) {
  const now = new Date();
  const [spanMonths, setSpanMonths] = useState(6);
  const [start, setStart] = useState(new Date(now.getFullYear(), now.getMonth(), 1));

  const months = useMemo(
    () =>
      Array.from({ length: spanMonths }, (_, i) => {
        const d = new Date(start.getFullYear(), start.getMonth() + i, 1);
        return { year: d.getFullYear(), month: d.getMonth(), label: d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) };
      }),
    [start, spanMonths],
  );
  const columnCount = spanMonths * WEEKS_PER_MONTH;

  const today = todayKey();
  const todayColumn = useMemo(() => {
    const [y, m, d] = today.split('-').map(Number);
    const idx = (y - start.getFullYear()) * 12 + (m - 1 - start.getMonth());
    return idx >= 0 && idx < spanMonths ? idx * WEEKS_PER_MONTH + Math.min(3, Math.floor((d - 1) / 7)) : -1;
  }, [today, start, spanMonths]);

  /** rowName -> week column -> tickets. */
  const grid = useMemo(() => {
    const result = new Map<string, Ticket[][]>();
    for (const row of rows) result.set(row, Array.from({ length: columnCount }, () => []));
    for (const ticket of tickets) {
      const aggregators = aggregatorsOf(ticket);
      const targets = aggregators.includes(ALL) ? rows : rows.filter((r) => aggregators.includes(r));
      if (!targets.length) continue;
      const columns = new Set<number>();
      for (const key of ticketDateSpan(ticket)) {
        const [y, m, d] = key.split('-').map(Number);
        const idx = (y - start.getFullYear()) * 12 + (m - 1 - start.getMonth());
        if (idx < 0 || idx >= spanMonths) continue;
        columns.add(idx * WEEKS_PER_MONTH + Math.min(3, Math.floor((d - 1) / 7)));
      }
      for (const row of targets) {
        const cells = result.get(row)!;
        for (const column of columns) cells[column].push(ticket);
      }
    }
    for (const cells of result.values()) {
      for (const list of cells) list.sort((a, b) => a.brand.localeCompare(b.brand) || a.title.localeCompare(b.title));
    }
    return result;
  }, [tickets, rows, columnCount, start, spanMonths]);

  /** Merge neighbouring weeks that hold exactly the same campaigns. */
  function groupsFor(cells: Ticket[][]): CellGroup[] {
    const groups: CellGroup[] = [];
    const signature = (list: Ticket[]) => list.map((t) => t.id).join('|');
    for (let col = 0; col < cells.length; col++) {
      const sig = signature(cells[col]);
      const last = groups[groups.length - 1];
      if (sig && last && last.to === col - 1 && signature(last.tickets) === sig) {
        last.to = col;
      } else {
        groups.push({ from: col, to: col, tickets: cells[col] });
      }
    }
    return groups;
  }

  function moveBy(delta: number) {
    setStart(new Date(start.getFullYear(), start.getMonth() + delta * spanMonths, 1));
  }

  const rangeLabel = `${months[0].label} – ${months[months.length - 1].label}`;

  return (
    <div className="mx">
      <div className="mx-toolbar">
        <select value={spanMonths} onChange={(e) => setSpanMonths(Number(e.target.value))} aria-label="Matrix range">
          {SPANS.map((s) => (
            <option key={s.months} value={s.months}>
              {s.label}
            </option>
          ))}
        </select>
        <button className="btn btn-ghost" onClick={() => moveBy(-1)} aria-label="Previous">
          <IconChevronLeft size={17} />
        </button>
        <strong className="mx-range">{rangeLabel}</strong>
        <button className="btn btn-ghost" onClick={() => moveBy(1)} aria-label="Next">
          <IconChevronRight size={17} />
        </button>
        <button className="btn btn-ghost" onClick={() => setStart(new Date(now.getFullYear(), now.getMonth(), 1))}>
          Today
        </button>
      </div>

      <div className="mx-scroll">
        <div className="mx-grid" style={{ ['--mx-cols' as string]: columnCount }}>
          <div className="mx-corner" style={{ gridRow: '1 / span 2', gridColumn: 1 }}>
            Aggregator
          </div>
          {months.map((m, i) => (
            <div
              key={`${m.year}-${m.month}`}
              className="mx-month"
              style={{ gridRow: 1, gridColumn: `${i * WEEKS_PER_MONTH + 2} / span ${WEEKS_PER_MONTH}` }}
            >
              {m.label}
            </div>
          ))}
          {Array.from({ length: columnCount }, (_, col) => (
            <div
              key={`wk-${col}`}
              className={`mx-week ${col === todayColumn ? 'is-now' : ''}`}
              style={{ gridRow: 2, gridColumn: col + 2 }}
            >
              Week {(col % WEEKS_PER_MONTH) + 1}
            </div>
          ))}

          {rows.map((row, r) => (
            <MatrixRow
              key={row}
              name={row}
              gridRow={r + 3}
              groups={groupsFor(grid.get(row)!)}
              todayColumn={todayColumn}
              onOpen={onOpen}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function MatrixRow({
  name,
  gridRow,
  groups,
  todayColumn,
  onOpen,
}: {
  name: string;
  gridRow: number;
  groups: CellGroup[];
  todayColumn: number;
  onOpen: (ticket: Ticket) => void;
}) {
  return (
    <>
      <div className="mx-row-label" style={{ gridRow, gridColumn: 1 }}>
        {name}
      </div>
      {groups.map((group) => (
        <div
          key={`${name}-${group.from}`}
          className={`mx-cell ${group.tickets.length ? 'has-items' : ''} ${
            todayColumn >= group.from && todayColumn <= group.to ? 'is-now' : ''
          }`}
          style={{ gridRow, gridColumn: `${group.from + 2} / ${group.to + 3}` }}
        >
          {group.tickets.map((ticket) => (
            <button
              key={ticket.id}
              type="button"
              className={`mx-chip ${STATUS_CLASS[ticket.status] ?? ''}`}
              title={`${ticket.id} · ${ticket.brand} · ${ticket.title} · ${ticket.status}`}
              onClick={() => onOpen(ticket)}
            >
              <b>{ticket.brand}</b>
              <span>{ticket.title}</span>
            </button>
          ))}
        </div>
      ))}
    </>
  );
}
