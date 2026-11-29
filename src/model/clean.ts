import type { StepId } from "../engine/simulate.ts";

export type EventType = "start" | "done" | "sent" | "changes" | "approved" | "collected";
export type EventMap = Record<string, { step: StepId; type: EventType }>;

export type RawEvent = { record_id: string; order_id: string; event: string; occurred_at: string; note: string };

/** atMin is minutes since week 1 began, in store time, or null when the log had no time. */
export type CleanEvent = { recordId: string; orderId: string; step: StepId; type: EventType; atMin: number | null };

export type CleanReport = {
  rows: number;
  kept: number;
  duplicates: number;
  untimed: number;
  /** Kept rows whose time was typed in a format other than ISO and was converted. */
  reformatted: number;
  unreadableTimes: number;
  unknownOrders: number;
  unmappedNames: Record<string, number>;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Store time is UTC-07:00 all year, so local formats get a fixed offset. */
const STORE_OFFSET_MIN = 420;
const SAME_EVENT_MIN = 1;

function utcMinute(y: number, mon: number, d: number, h: number, mi: number, s: number, offsetMin: number): number | null {
  if (h > 23 || mi > 59 || s > 59) return null;
  const ms = Date.UTC(y, mon, d, h, mi, s);
  const back = new Date(ms);
  if (back.getUTCMonth() !== mon || back.getUTCDate() !== d) return null;
  return ms / 60000 + offsetMin;
}

export function parseTimestamp(text: string, week1StartMin: number): number | null {
  const t = text.trim();
  const since = (v: number | null): number | null => (v === null ? null : v - week1StartMin);

  let m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d+)?(?:Z|([+-])(\d\d):(\d\d))$/.exec(t);
  if (m) {
    const offset = m[7] ? (Number(m[8]) * 60 + Number(m[9])) * (m[7] === "-" ? 1 : -1) : 0;
    return since(utcMinute(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!, offset));
  }
  m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)$/.exec(t);
  if (m) return since(utcMinute(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, 0, STORE_OFFSET_MIN));

  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d\d) (AM|PM)$/.exec(t);
  if (m) {
    if (+m[4]! < 1 || +m[4]! > 12) return null;
    const hour = (+m[4]! % 12) + (m[6] === "PM" ? 12 : 0);
    return since(utcMinute(+m[3]!, +m[1]! - 1, +m[2]!, hour, +m[5]!, 0, STORE_OFFSET_MIN));
  }
  m = /^(\d\d) ([A-Z][a-z]{2}) (\d{4}) (\d\d):(\d\d)$/.exec(t);
  if (m) {
    const month = MONTHS.indexOf(m[2]!);
    return month < 0 ? null : since(utcMinute(+m[3]!, month, +m[1]!, +m[4]!, +m[5]!, 0, STORE_OFFSET_MIN));
  }
  return null;
}

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  const endCell = (): void => {
    cells.push(cell);
    cell = "";
  };
  const endRow = (): void => {
    endCell();
    if (cells.length > 1 || cells[0] !== "") rows.push(cells);
    cells = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") endCell();
    else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  if (cell !== "" || cells.length > 0) endRow();
  const header = rows.shift();
  if (!header) throw new Error("the file has no header row");
  return rows.map((r) => {
    if (r.length !== header.length) throw new Error(`expected ${header.length} cells but found ${r.length}`);
    return Object.fromEntries(header.map((h, i) => [h, r[i]!]));
  });
}

export function cleanEvents(
  rows: readonly RawEvent[],
  map: EventMap,
  knownOrders: ReadonlySet<string>,
  week1StartMin: number,
): { events: CleanEvent[]; report: CleanReport } {
  const report: CleanReport = {
    rows: rows.length,
    kept: 0,
    duplicates: 0,
    untimed: 0,
    reformatted: 0,
    unreadableTimes: 0,
    unknownOrders: 0,
    unmappedNames: {},
  };
  const kept: CleanEvent[] = [];
  const byKey = new Map<string, number[]>();
  const lastOfOrder = new Map<string, number>();

  for (const row of rows) {
    const target = Object.hasOwn(map, row.event) ? map[row.event] : undefined;
    if (!target) {
      report.unmappedNames[row.event] = (report.unmappedNames[row.event] ?? 0) + 1;
      continue;
    }
    if (!knownOrders.has(row.order_id)) {
      report.unknownOrders++;
      continue;
    }
    const atMin = parseTimestamp(row.occurred_at, week1StartMin);
    if (atMin === null && row.occurred_at.trim() !== "") {
      report.unreadableTimes++;
      continue;
    }
    const key = `${row.order_id}|${target.step}|${target.type}`;
    const same = byKey.get(key) ?? [];
    const twin = same.find((i) => {
      const t = kept[i]!.atMin;
      if (t === null || atMin === null) return lastOfOrder.get(row.order_id) === i;
      return Math.abs(t - atMin) <= SAME_EVENT_MIN;
    });
    if (twin !== undefined) {
      report.duplicates++;
      const old = kept[twin]!;
      if (old.atMin === null && atMin !== null) kept[twin] = { ...old, recordId: row.record_id, atMin };
      continue;
    }
    if (atMin !== null && !/^\d{4}-\d\d-\d\dT/.test(row.occurred_at.trim())) report.reformatted++;
    byKey.set(key, [...same, kept.length]);
    lastOfOrder.set(row.order_id, kept.length);
    kept.push({ recordId: row.record_id, orderId: row.order_id, step: target.step, type: target.type, atMin });
  }

  report.kept = kept.length;
  report.untimed = kept.filter((e) => e.atMin === null).length;
  const events = kept.sort((a, b) => (a.atMin ?? Number.MAX_VALUE) - (b.atMin ?? Number.MAX_VALUE));
  return { events, report };
}
