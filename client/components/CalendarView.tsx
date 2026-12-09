import { useMemo, useState } from 'react';
import {
  STATUSES,
  tabName,
  ticketDateSpan,
  toDateKey,
  todayKey,
  visibleTabs,
  type Ticket,
} from '../../shared/spec';
import type { AppUser } from '../api';
import { formatDateKey, statusClass } from '../lib/format';
import { useCalendarRange } from '../lib/calendarRange';
import { CalendarNav } from './CalendarNav';
import { MonthGrid, type DateBasis } from './MonthGrid';
import './calendar.css';

interface Props {
  user: AppUser;
  tickets: Ticket[];
  onOpen: (ticket: Ticket) => void;
}

export function CalendarView({ user, tickets, onOpen }: Props) {
  const range = useCalendarRange();
  const [area, setArea] = useState('');
  const [brand, setBrand] = useState('');
  const [status, setStatus] = useState('');
  const [basis, setBasis] = useState<DateBasis>('campaign');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const tabs = visibleTabs(user);
  const today = todayKey();

  const filtered = useMemo(
    () =>
      tickets.filter((ticket) => {
        if (area && ticket.area !== area) return false;
        if (brand && !ticket.brands.includes(brand)) return false;
        if (status && ticket.status !== status) return false;
        return true;
      }),
    [tickets, area, brand, status],
  );

  const byDay = useMemo(() => {
    const map = new Map<string, Ticket[]>();
    for (const ticket of filtered) {
      // A multi-day campaign (Start/End Date) keeps appearing on every day
      // it runs, not just the first — see ticketDateSpan().
      const keys = basis === 'campaign' ? ticketDateSpan(ticket) : [toDateKey(ticket.createdAt)];
      for (const key of keys) {
        const list = map.get(key);
        if (list) list.push(ticket);
        else map.set(key, [ticket]);
      }
    }
    for (const list of map.values()) list.sort((a, b) => a.id.localeCompare(b.id));
    return map;
  }, [filtered, basis]);

  // Each request counts once, however many days of the range it runs for.
  const monthTotal = useMemo(() => {
    const ids = new Set<string>();
    for (const group of range.groups) {
      for (const cell of group.cells) {
        if (!cell.inMonth) continue;
        for (const ticket of byDay.get(cell.key) ?? []) ids.add(ticket.id);
      }
    }
    return ids.size;
  }, [range.groups, byDay]);

  const selectedTickets = selectedDay ? (byDay.get(selectedDay) ?? []) : [];

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Calendar</h1>
          <p>
            {monthTotal} request{monthTotal === 1 ? '' : 's'} in {range.label}, placed by{' '}
            {basis === 'campaign' ? 'campaign date' : 'submission date'}.
          </p>
        </div>
        <div className="head-actions">
          <CalendarNav range={range} showLabel={false} />
        </div>
      </header>

      <div className="filters">
        <select value={basis} onChange={(e) => setBasis(e.target.value as DateBasis)}>
          <option value="campaign">By campaign date</option>
          <option value="submitted">By submission date</option>
        </select>
        <select value={area} onChange={(e) => setArea(e.target.value)}>
          <option value="">All tabs</option>
          {tabs.map((tab) => (
            <option key={tab.id} value={tab.id}>
              {tab.name}
            </option>
          ))}
        </select>
        <select value={brand} onChange={(e) => setBrand(e.target.value)}>
          <option value="">All brands</option>
          {user.allowedBrands.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {range.groups.map((group) => (
        <div key={group.key}>
          {group.title && <h3 className="cal-month-title">{group.title}</h3>}
          <MonthGrid
            cells={group.cells}
            tickets={filtered}
            basis={basis}
            today={today}
            selectedDay={selectedDay}
            onSelectDay={setSelectedDay}
            onOpen={onOpen}
            showTabPrefix={!area}
            maxLanes={range.view === 'week' ? 10 : undefined}
            barTitle={(ticket) => `${tabName(ticket.area)} · ${ticket.title}`}
          />
        </div>
      ))}

      {selectedDay && (
        <div className="panel">
          <h2>{formatDateKey(selectedDay)}</h2>
          <p className="muted small">
            {selectedTickets.length} request{selectedTickets.length === 1 ? '' : 's'} on this day.
          </p>
          <div className="cal-day-rows">
            {selectedTickets.map((ticket) => (
              <button
                key={ticket.id}
                type="button"
                className="cal-day-row"
                onClick={() => onOpen(ticket)}
              >
                <span className="cell-id">{ticket.id}</span>
                <span className="cal-row-title">{ticket.title}</span>
                <span className="cal-row-meta">
                  {tabName(ticket.area)} · {ticket.brand}
                </span>
                <span className={statusClass(ticket.status)}>
                  {ticket.status}
                </span>
              </button>
            ))}
            {!selectedTickets.length && <p className="empty-note">Nothing on this day.</p>}
          </div>
        </div>
      )}
    </section>
  );
}
