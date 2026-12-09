import { useMemo, useState } from 'react';
import { buildMonthCells, buildWeekCells, type DayCell } from '../components/MonthGrid';

export type RangeView = 'week' | 'month' | 'two-months' | 'quarter' | 'year';

export const RANGE_VIEWS: { id: RangeView; label: string }[] = [
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'two-months', label: '2 Months' },
  { id: 'quarter', label: 'Quarter' },
  { id: 'year', label: 'Year' },
];

/** One block of the calendar: a single week row, or one month's grid. */
export interface RangeGroup {
  key: string;
  /** Empty for a single-block view (the toolbar label already says it). */
  title: string;
  cells: DayCell[];
}

const STORAGE_KEY = 'growth.calendarView';
const MONTHS_IN: Record<Exclude<RangeView, 'week'>, number> = {
  month: 1,
  'two-months': 2,
  quarter: 3,
  year: 12,
};

function readStoredView(): RangeView {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (RANGE_VIEWS.some((v) => v.id === stored)) return stored as RangeView;
  } catch {
    /* storage can be blocked */
  }
  return 'month';
}

const monthName = (year: number, month: number, long = true) =>
  new Date(year, month, 1).toLocaleDateString(undefined, { month: long ? 'long' : 'short', year: 'numeric' });

/**
 * The shared navigation state for both calendars: which range is on screen
 * (week, month, two months, quarter, year), where it sits, and the blocks of
 * days to draw for it.
 */
export function useCalendarRange() {
  const [view, setViewState] = useState<RangeView>(readStoredView);
  const [anchor, setAnchor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  });

  function setView(next: RangeView) {
    setViewState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* storage can be blocked */
    }
  }

  function move(delta: number) {
    if (view === 'week') {
      setAnchor(new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + 7 * delta));
    } else {
      setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + MONTHS_IN[view] * delta, 1));
    }
  }

  function today() {
    const now = new Date();
    setAnchor(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  }

  const { groups, label } = useMemo(() => {
    const year = anchor.getFullYear();
    const month = anchor.getMonth();

    if (view === 'week') {
      const start = new Date(year, month, anchor.getDate() - anchor.getDay());
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
      const fmt = (d: Date, withYear: boolean) =>
        d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}) });
      return {
        groups: [{ key: `w-${start.getTime()}`, title: '', cells: buildWeekCells(start) }] as RangeGroup[],
        label: `${fmt(start, start.getFullYear() !== end.getFullYear())} – ${fmt(end, true)}`,
      };
    }

    const count = MONTHS_IN[view];
    const firstMonth = view === 'quarter' ? Math.floor(month / 3) * 3 : view === 'year' ? 0 : month;
    const list: RangeGroup[] = [];
    for (let i = 0; i < count; i++) {
      const d = new Date(year, firstMonth + i, 1);
      list.push({
        key: `m-${d.getFullYear()}-${d.getMonth()}`,
        title: count > 1 ? monthName(d.getFullYear(), d.getMonth()) : '',
        cells: buildMonthCells(d.getFullYear(), d.getMonth()),
      });
    }
    const last = new Date(year, firstMonth + count - 1, 1);
    const text =
      view === 'month'
        ? monthName(year, month)
        : view === 'two-months'
          ? `${monthName(year, firstMonth, false)} – ${monthName(last.getFullYear(), last.getMonth(), false)}`
          : view === 'quarter'
            ? `Q${Math.floor(month / 3) + 1} ${year}`
            : String(year);
    return { groups: list, label: text };
  }, [anchor, view]);

  return { view, setView, label, groups, prev: () => move(-1), next: () => move(1), today };
}

export type CalendarRange = ReturnType<typeof useCalendarRange>;
