import { z } from "zod";
import { makeCalendar } from "../engine/calendar.ts";
import type { PlacedOrder, Store } from "./predict.ts";
import { cleanEvents, parseCsv, parseTimestamp, type CleanEvent, type CleanReport, type EventMap, type RawEvent } from "./clean.ts";

const DAY = 1440;
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Long enough for every order to clear even in a badly overloaded run. */
const CALENDAR_DAYS = 400;

export type Schedule = { openMin: number; closeMin: number; cutoffMin: number; workdays: readonly number[] };

export const calendarFor = (s: Schedule): Store["calendar"] =>
  makeCalendar({ openMin: s.openMin, closeMin: s.closeMin, workdays: s.workdays, closedDays: [], days: CALENDAR_DAYS });

const clockTime = z.string().regex(/^\d\d:\d\d$/);
const companySchema = z.object({
  name: z.string(),
  timeZone: z.literal("UTC-07:00"),
  observesDaylightSaving: z.literal(false),
  staffing: z.object({ payment: z.int().min(1), stock: z.int().min(1), proof: z.int().min(1), pack: z.int().min(1) }),
  staffShared: z.literal(false),
  workingHours: z.object({ days: z.array(z.enum(DAY_NAMES)), start: clockTime, end: clockTime }),
  carrier: z.object({ days: z.array(z.enum(DAY_NAMES)), cutoff: clockTime }),
  calendar: z.object({ week1Start: z.string(), cutoffAt: z.string(), week4End: z.string(), holidays: z.array(z.never()) }),
});
export type Company = z.infer<typeof companySchema>;
export const parseCompany = (json: unknown): Company => companySchema.parse(json);

const minuteOfDay = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

/** Absolute UTC minute of week 1's first midnight; parseTimestamp subtracts it. */
export function week1StartOf(company: Company): number {
  const at = parseTimestamp(company.calendar.week1Start, 0);
  if (at === null) throw new Error("company.json has an unreadable week1Start");
  return at;
}

export function minuteOf(iso: string, week1StartMin: number): number {
  const at = parseTimestamp(iso, week1StartMin);
  if (at === null) throw new Error(`unreadable time ${iso}`);
  return at;
}

export const scheduleOf = (company: Company): Schedule => ({
  openMin: minuteOfDay(company.workingHours.start),
  closeMin: minuteOfDay(company.workingHours.end),
  cutoffMin: minuteOfDay(company.carrier.cutoff),
  workdays: company.workingHours.days.map((d) => DAY_NAMES.indexOf(d)),
});

export function buildStore(company: Company): Store {
  if (company.carrier.days.join() !== company.workingHours.days.join()) throw new Error("carrier days must match working days");
  const schedule = scheduleOf(company);
  return {
    calendar: calendarFor(schedule),
    cutoffMin: schedule.cutoffMin,
    staff: [company.staffing.payment, company.staffing.stock, company.staffing.proof, company.staffing.pack],
  };
}

/** An order is on time through the end of its promised local date. */
export function promisedByMinute(date: string, week1StartMin: number): number {
  const midnight = parseTimestamp(`${date} 00:00`, week1StartMin);
  if (midnight === null) throw new Error(`unreadable date ${date}`);
  return midnight + DAY - 0.001;
}

export const placedOrder = (orderId: string, placedAt: string, promisedShipDate: string, week1StartMin: number): PlacedOrder => ({
  orderId,
  placedAtMin: minuteOf(placedAt, week1StartMin),
  promisedByMin: promisedByMinute(promisedShipDate, week1StartMin),
});

export type DevData = {
  store: Store;
  company: Company;
  week1StartMin: number;
  orders: PlacedOrder[];
  events: CleanEvent[];
  report: CleanReport;
};

export function loadDev(companyJson: unknown, ordersCsv: string, eventsCsv: string, map: EventMap): DevData {
  const company = parseCompany(companyJson);
  const week1StartMin = week1StartOf(company);
  const orders = parseCsv(ordersCsv).map((r) => placedOrder(r.order_id!, r.placed_at!, r.promised_ship_date!, week1StartMin));
  const known = new Set(orders.map((o) => o.orderId));
  const { events, report } = cleanEvents(parseCsv(eventsCsv) as RawEvent[], map, known, week1StartMin);
  return { store: buildStore(company), company, week1StartMin, orders, events, report };
}
