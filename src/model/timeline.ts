import type { CleanEvent } from "./clean.ts";

export type TimedEvent = Omit<CleanEvent, "atMin"> & { atMin: number; imputed: boolean };

/** Stage numbers match the engine: 0 payment, 1 stock, 2 proof, 3 customer wait, 4 pack, 5 waiting for the carrier. */
export type OpenState = { stage: number; since: number; inProgress: boolean };

export type OrderTimeline = { orderId: string; events: TimedEvent[]; handoffAtMin: number | null };

const idNumber = (recordId: string): number => Number(recordId.replace(/\D/g, ""));

/** Rows without a time get the time of the row logged just before them, and stay marked as imputed. */
export function buildTimelines(events: readonly CleanEvent[], beforeMin: number): Map<string, OrderTimeline> {
  const logged = [...events].sort((a, b) => idNumber(a.recordId) - idNumber(b.recordId));
  const timelines = new Map<string, OrderTimeline>();
  let last = 0;
  for (const e of logged) {
    if (e.atMin !== null) last = e.atMin;
    const timed: TimedEvent = { ...e, atMin: e.atMin ?? last, imputed: e.atMin === null };
    if (timed.atMin >= beforeMin) continue;
    const line = timelines.get(e.orderId) ?? { orderId: e.orderId, events: [], handoffAtMin: null };
    line.events.push(timed);
    if (e.type === "collected") line.handoffAtMin = timed.atMin;
    timelines.set(e.orderId, line);
  }
  return timelines;
}

export function openState(line: OrderTimeline | undefined, placedAtMin: number): OpenState | null {
  const e = line?.events.at(-1);
  if (!e) return { stage: 0, since: placedAtMin, inProgress: false };
  const queued = (stage: number): OpenState => ({ stage, since: e.atMin, inProgress: false });
  const working = (stage: number): OpenState => ({ stage, since: e.atMin, inProgress: true });
  switch (`${e.step} ${e.type}`) {
    case "payment start":
      return working(0);
    case "payment done":
      return queued(1);
    case "stock start":
      return working(1);
    case "stock done":
    case "proof changes":
      return queued(2);
    case "proof start":
      return working(2);
    case "proof sent":
      return queued(3);
    case "proof approved":
      return queued(4);
    case "pack start":
      return working(4);
    case "pack done":
      return queued(5);
    default:
      return null;
  }
}
