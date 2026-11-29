"use client";

import { useEffect, useMemo, useState } from "react";
import { COLUMNS, DAY, laneAt, lastMinute, type Track } from "@/site/site";
import { Button } from "./ui/controls";

const MAX_TICKETS = 60;
const STEP_MIN = 120;

function Tickets({ total, late }: { total: number; late: number }) {
  const shown = Math.min(total, MAX_TICKETS);
  const lateShown = total === 0 ? 0 : Math.round((late / total) * shown);
  return (
    <div aria-hidden="true" className="flex min-h-16 flex-wrap content-start gap-0.5">
      {Array.from({ length: shown }, (_, i) => (
        <span key={i} className={i < lateShown ? "ticket ticket-late" : "ticket"} />
      ))}
      {total > MAX_TICKETS && <span className="text-xs">+{total - MAX_TICKETS}</span>}
    </div>
  );
}

function Lane({ title, tracks, now, note }: { title: string; tracks: readonly Track[]; now: number; note: string }) {
  const frame = useMemo(() => laneAt(tracks, now), [tracks, now]);
  return (
    <div className="docket p-4" data-testid="lane">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6">
        <h3 className="text-2xl font-bold">{title}</h3>
        <p className="font-head text-2xl font-bold text-late">
          <span aria-hidden="true">▼ </span>
          {frame.late} late
        </p>
      </div>
      <ol className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {COLUMNS.map((name, i) => (
          <li key={name} className="min-w-0 border-l-2 border-ink pl-2">
            <span className="font-head font-semibold">{name}</span>{" "}
            <span className="text-sm">
              {frame.columns[i]!.total}
              {frame.columns[i]!.late > 0 && <span className="text-late"> ({frame.columns[i]!.late} late)</span>}
            </span>
            <Tickets {...frame.columns[i]!} />
          </li>
        ))}
        <li className="min-w-0 border-l-2 border-ink pl-2">
          <span className="font-head font-semibold">Out</span>
          <span className="block text-2xl font-semibold">{frame.out}</span>
        </li>
      </ol>
      <p className="mt-2 text-sm text-faded">{note}</p>
    </div>
  );
}

export function Replay({ actual, simulated, name }: { actual: readonly Track[]; simulated: readonly Track[] | null; name: string }) {
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const end = useMemo(() => Math.ceil(Math.max(lastMinute(actual), simulated ? lastMinute(simulated) : 0) / DAY) * DAY, [actual, simulated]);
  const at = Math.min(now, end);

  useEffect(() => {
    if (!playing) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setInterval(
      () =>
        setNow((t) => {
          const next = Math.min(t + (calm ? DAY : STEP_MIN), end);
          if (next === end) setPlaying(false);
          return next;
        }),
      calm ? 1000 : 60,
    );
    return () => clearInterval(timer);
  }, [playing, end]);

  const day = Math.min(Math.floor(at / DAY) + 1, end / DAY);
  const jump = (d: number): void => {
    setPlaying(false);
    setNow(Math.min(Math.max((Math.floor(at / DAY) + d) * DAY, 0), end));
  };
  return (
    <div>
      <div className="sticky top-0 z-10 mb-4 grid items-center gap-3 border-2 border-ink bg-paper p-3 sm:grid-cols-[auto_auto_1fr]">
        <p className="font-head text-3xl font-bold" data-testid="day">
          DAY {day}
        </p>
        <div className="flex gap-2">
          <Button aria-label="Back one day" onClick={() => jump(-1)}>
            &lt;
          </Button>
          <Button
            className="w-24"
            onClick={() => {
              if (at >= end) setNow(0);
              setPlaying(!playing);
            }}
          >
            {playing ? "Pause" : "Play"}
          </Button>
          <Button aria-label="Forward one day" onClick={() => jump(1)}>
            &gt;
          </Button>
        </div>
        <input
          type="range"
          aria-label="Day of the month"
          aria-valuetext={`Day ${day}`}
          className="h-11 w-full accent-ink"
          min={0}
          max={end}
          step={STEP_MIN}
          value={at}
          onChange={(e) => {
            setPlaying(false);
            setNow(e.target.valueAsNumber);
          }}
        />
      </div>
      <div className="grid gap-4">
        <Lane title="As it happened" tracks={actual} now={at} note="From the records." />
        {simulated ? (
          <Lane title={`With ${name.toLowerCase()} (estimate)`} tracks={simulated} now={at} note="One simulated month: the run with the median number of late orders." />
        ) : (
          <div className="docket grid min-h-40 place-items-center p-4" role="status">
            Simulating…
          </div>
        )}
      </div>
    </div>
  );
}
