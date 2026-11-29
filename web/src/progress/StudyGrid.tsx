// The study grid (W21, BR14.1, BR14.4, Q2 A): a table of three rows, Monday to Sunday, with the
// weekday headers. Each cell says its date and "estudiado" or "no estudiado" to a screen reader;
// a studied day carries ✓ (not only colour), a day not studied an empty dot, a day still to come
// nothing, and today reads "Hoy". The days arrive already computed by the server (C4).
import type { StudyDay } from '../api/types';
import { WEEKDAY_NAMES, WEEKDAY_SHORT, dayLabel } from './plantText';

export const GRID_TEXT = {
  title: 'Días estudiados - últimas 3 semanas',
  empty: 'Aún no hay días estudiados',
  today: 'Hoy',
} as const;

const DAYS_PER_WEEK = 7;

function DayCell({ day }: { day: StudyDay }) {
  const mark = day.isFuture ? '' : day.studied ? '✓' : '·';
  return (
    <td
      className={`study-day${day.studied ? ' study-day-studied' : ''}${day.isToday ? ' study-day-today' : ''}`}
      data-testid="study-grid-day"
      data-date={day.date}
      data-studied={day.studied ? 'true' : 'false'}
      data-future={day.isFuture ? 'true' : undefined}
    >
      <span aria-hidden="true" className="study-day-mark">
        {mark}
      </span>
      {day.isToday && <span className="study-day-label">{GRID_TEXT.today}</span>}
      <span className="visually-hidden">{dayLabel(day)}</span>
    </td>
  );
}

export function StudyGrid({
  days,
  titleId = 'study-grid-title',
}: {
  days: StudyDay[];
  titleId?: string;
}) {
  const weeks: StudyDay[][] = [];
  for (let index = 0; index < days.length; index += DAYS_PER_WEEK) {
    weeks.push(days.slice(index, index + DAYS_PER_WEEK));
  }
  const anyStudied = days.some((day) => day.studied);
  return (
    <section className="card screen" aria-labelledby={titleId} data-testid="study-grid">
      <h2 id={titleId}>{GRID_TEXT.title}</h2>
      <table className="study-grid">
        <thead>
          <tr>
            {WEEKDAY_SHORT.map((short, index) => (
              <th scope="col" key={short} abbr={WEEKDAY_NAMES[index]}>
                <span aria-hidden="true">{short}</span>
                <span className="visually-hidden">{WEEKDAY_NAMES[index]}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]?.date}>
              {week.map((day) => (
                <DayCell key={day.date} day={day} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!anyStudied && (
        <p className="secondary-text" data-testid="study-grid-empty">
          {GRID_TEXT.empty}
        </p>
      )}
    </section>
  );
}
