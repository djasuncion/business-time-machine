"use client";

import { useMemo } from "react";
import { STEP_IDS, type StepId } from "@/engine/simulate";
import { parseCsv, type EventMap, type EventType } from "@/model/clean";
import { ALLOWED_TYPES } from "@/model/process-map";
import { mapProblems, type Site, type SiteData } from "@/site/site";
import { Button, Section } from "./ui/controls";

const STEP_TITLES: Record<StepId, string> = { payment: "1 Payment", stock: "2 Stock", proof: "3 Proof", pack: "4 Pack", handoff: "5 Handoff" };
const TARGETS = STEP_IDS.flatMap((step) => ALLOWED_TYPES[step].map((type) => `${step} ${type}`));

export function Records({
  data,
  site,
  map,
  mapChanged,
  confirmed,
  onMove,
  onConfirm,
  onReset,
}: {
  data: SiteData;
  site: Site;
  map: EventMap;
  mapChanged: boolean;
  confirmed: boolean;
  onMove: (event: string, step: StepId, type: EventType) => void;
  onConfirm: () => void;
  onReset: () => void;
}) {
  const sample = useMemo(() => parseCsv(data.eventsCsv).slice(80, 92), [data.eventsCsv]);
  const { report } = site.dev;
  const problems = mapProblems(map);
  const evidence = new Map(site.draft.mapping.map((m) => [m.event, m]));
  return (
    <Section id="records" number={1} title="Messy records in, process map out">
      <p className="mb-5 max-w-prose">
        Staff logged {report.rows.toLocaleString()} rows in several tools over two weeks. Claude Code drafted which step each of the{" "}
        {site.draft.mapping.length} event names belongs to. Plain code checked its evidence. Now a person has to agree.
      </p>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="docket min-w-0 p-4">
          <h3 className="mb-2 text-xl font-semibold">The log, as typed</h3>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Sample of the raw log">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b-2 border-ink">
                  {["Order", "Event", "When", "Note"].map((h) => (
                    <th key={h} scope="col" className="py-1 pr-3">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sample.map((r) => (
                  <tr key={r.record_id} className="border-b border-rule">
                    <td className="whitespace-nowrap py-1 pr-3">{r.order_id}</td>
                    <td className="py-1 pr-3">{r.event}</td>
                    <td className="py-1 pr-3 break-all sm:break-normal sm:whitespace-nowrap">{r.occurred_at || "(blank)"}</td>
                    <td className="py-1">{r.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm">
            Cleaning kept {report.kept.toLocaleString()} rows. It dropped {report.duplicates} logged twice and {report.unreadableTimes + report.unknownOrders} it
            could not read or place. It converted {report.reformatted.toLocaleString()} times typed in other formats to one format. {report.untimed} kept rows had no
            time, so they count for order but not for durations.
          </p>
        </div>
        <div className="docket min-w-0 p-4">
          <h3 className="text-xl font-semibold">Process map drafted by AI</h3>
          <p className="mb-3 text-sm text-faded">
            Saved replay of one {data.draft.model} run on {data.draft.date}. Nothing runs live.{" "}
            {site.flags.length === 0 ? "All cited records check out." : `${site.flags.length} claims failed the checks.`}
          </p>
          {site.flags.length > 0 && (
            <ul className="mb-3 list-disc pl-5 text-sm">
              {site.flags.map((f) => (
                <li key={`${f.event} ${f.problem}`}>
                  {f.event ?? "Map"}: {f.problem}
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-2">
            {STEP_IDS.map((step) => {
              const names = Object.entries(map).filter(([, t]) => t.step === step);
              return (
                <details key={step} className="border border-rule bg-paper px-3 py-1">
                  <summary className="cursor-pointer py-2 font-head text-lg font-semibold">
                    {STEP_TITLES[step]} <span className="font-body text-sm font-normal text-faded">{names.length} event names</span>
                  </summary>
                  <ul>
                    {names.map(([event, target]) => (
                      <li key={event} className="grid items-center gap-2 border-t border-rule py-2 sm:grid-cols-[1fr_auto]">
                        <span className="min-w-0 break-words">
                          {event}
                          <span className="block text-sm text-faded">
                            Evidence {evidence.get(event)?.evidence.join(", ")}; confidence {evidence.get(event)?.confidence}
                          </span>
                        </span>
                        <select
                          aria-label={`Step for ${event}`}
                          className="h-11 border-2 border-ink bg-docket px-2"
                          value={`${target.step} ${target.type}`}
                          onChange={(e) => {
                            const [s, t] = e.target.value.split(" ") as [StepId, EventType];
                            onMove(event, s, t);
                          }}
                        >
                          {TARGETS.map((t) => (
                            <option key={t}>{t}</option>
                          ))}
                        </select>
                      </li>
                    ))}
                  </ul>
                </details>
              );
            })}
          </div>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer py-2">What the AI was asked, and what it noticed</summary>
            <ul className="list-disc pl-5">
              {site.draft.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
            <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap border border-rule p-2" tabIndex={0} aria-label="Prompt">
              {data.draft.prompt}
            </pre>
          </details>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button onClick={onConfirm} disabled={confirmed || problems.length > 0} className="bg-ink text-docket">
              {confirmed ? "Map confirmed" : "Confirm this map"}
            </Button>
            {problems.length > 0 && <span className="text-sm">Your map cannot be confirmed: {problems.join("; ")}.</span>}
            {mapChanged && <Button onClick={onReset}>Back to the AI draft</Button>}
            {mapChanged && <span className="text-sm">You changed the map. Results will be marked as unchecked.</span>}
          </div>
        </div>
      </div>
    </Section>
  );
}
