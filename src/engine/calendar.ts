export type CalendarSpec = {
  openMin: number;
  closeMin: number;
  /** 0 is Monday. Minute 0 of the simulation is midnight on a Monday. */
  workdays: readonly number[];
  closedDays: readonly number[];
  days: number;
};

export type Calendar = {
  openMin: number;
  minutesPerDay: number;
  /** Working minutes completed before each calendar day. */
  workBeforeDay: Float64Array;
  isOpen: Uint8Array;
  openDays: Int32Array;
};

const DAY = 1440;

export function makeCalendar(spec: CalendarSpec): Calendar {
  const minutesPerDay = spec.closeMin - spec.openMin;
  if (minutesPerDay <= 0) throw new Error("calendar must close after it opens");
  const workBeforeDay = new Float64Array(spec.days + 1);
  const isOpen = new Uint8Array(spec.days);
  const openDays: number[] = [];
  for (let d = 0; d < spec.days; d++) {
    const open = spec.workdays.includes(d % 7) && !spec.closedDays.includes(d);
    isOpen[d] = open ? 1 : 0;
    if (open) openDays.push(d);
    workBeforeDay[d + 1] = workBeforeDay[d]! + (open ? minutesPerDay : 0);
  }
  return { openMin: spec.openMin, minutesPerDay, workBeforeDay, isOpen, openDays: Int32Array.from(openDays) };
}

export function toWork(cal: Calendar, clockMin: number): number {
  const day = Math.floor(clockMin / DAY);
  if (day < 0) return 0;
  if (day >= cal.isOpen.length) throw new Error("time is past the end of the calendar");
  if (!cal.isOpen[day]) return cal.workBeforeDay[day]!;
  const into = clockMin - day * DAY - cal.openMin;
  return cal.workBeforeDay[day]! + Math.min(Math.max(into, 0), cal.minutesPerDay);
}

/** The earliest clock time by which this much work is done. */
export function toClock(cal: Calendar, workMin: number): number {
  const index = workMin <= 0 ? 0 : Math.ceil(workMin / cal.minutesPerDay) - 1;
  const day = cal.openDays[index];
  if (day === undefined) throw new Error("work runs past the end of the calendar");
  return day * DAY + cal.openMin + (workMin - index * cal.minutesPerDay);
}

export function nextCutoff(cal: Calendar, clockMin: number, cutoffMin: number): number {
  let day = Math.floor(clockMin / DAY);
  if (clockMin - day * DAY > cutoffMin) day++;
  while (day < cal.isOpen.length && !cal.isOpen[day]) day++;
  if (day >= cal.isOpen.length) throw new Error("no carrier collection before the calendar ends");
  return day * DAY + cutoffMin;
}
