// The study grid of U4 (W21, BR14.1, BR14.2, Q2 A), a pure function (NFR2.19): three weeks from
// Monday to Sunday; a day is studied when at least one completed session was closed on that local
// day, whether the goal was met or not. Days after today are empty (studied: false, isFuture).
import type { CompletedSession, StudyDay } from '../entities';
import { gridDays } from './days';

export function computeDays(sessions: readonly CompletedSession[], today: string): StudyDay[] {
  const studiedDays = new Set(sessions.map((session) => session.closedLocalDay));
  return gridDays(today).map((date) => {
    const isFuture = date > today;
    return {
      date,
      studied: !isFuture && studiedDays.has(date),
      isToday: date === today,
      isFuture,
    };
  });
}
