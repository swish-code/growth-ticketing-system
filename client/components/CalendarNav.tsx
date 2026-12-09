import { RANGE_VIEWS, type CalendarRange, type RangeView } from '../lib/calendarRange';
import { IconChevronLeft, IconChevronRight } from './Icons';

/** Previous / next / today, the range label and the Week-Month-Quarter-Year switch. */
export function CalendarNav({ range, showLabel = true }: { range: CalendarRange; showLabel?: boolean }) {
  return (
    <>
      <select
        value={range.view}
        onChange={(e) => range.setView(e.target.value as RangeView)}
        aria-label="Calendar view"
      >
        {RANGE_VIEWS.map((v) => (
          <option key={v.id} value={v.id}>
            {v.label}
          </option>
        ))}
      </select>
      <button className="btn btn-ghost" onClick={range.prev} aria-label="Previous">
        <IconChevronLeft size={17} />
      </button>
      {showLabel && <strong style={{ minWidth: '9rem', textAlign: 'center' }}>{range.label}</strong>}
      <button className="btn btn-ghost" onClick={range.next} aria-label="Next">
        <IconChevronRight size={17} />
      </button>
      <button className="btn btn-ghost" onClick={range.today}>
        Today
      </button>
    </>
  );
}
