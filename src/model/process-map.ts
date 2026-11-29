import { z } from "zod";
import { STEP_IDS, type StepId } from "../engine/simulate.ts";
import type { EventMap, EventType, RawEvent } from "./clean.ts";

export const ALLOWED_TYPES: Readonly<Record<StepId, readonly EventType[]>> = {
  payment: ["start", "done"],
  stock: ["start", "done"],
  proof: ["start", "sent", "approved", "changes"],
  pack: ["start", "done"],
  handoff: ["collected"],
};

const draftSchema = z.object({
  mapping: z.array(
    z.object({
      event: z.string(),
      step: z.enum(STEP_IDS),
      type: z.enum(["start", "done", "sent", "changes", "approved", "collected"]),
      evidence: z.array(z.string()),
      confidence: z.enum(["high", "medium", "low"]),
    }),
  ),
  notes: z.array(z.string()),
});

export type MapDraft = z.infer<typeof draftSchema>;
export type MapFlag = { event: string | null; problem: string };

export const parseDraft = (rawOutput: string): MapDraft => draftSchema.parse(JSON.parse(rawOutput));

/** Plain-code checks on the AI draft. An empty list means every claim in it holds. */
export function checkDraft(draft: MapDraft, rows: readonly RawEvent[]): MapFlag[] {
  const flags: MapFlag[] = [];
  const byId = new Map(rows.map((r) => [r.record_id, r]));
  const seen = new Set<string>();
  for (const m of draft.mapping) {
    const flag = (problem: string) => flags.push({ event: m.event, problem });
    if (seen.has(m.event)) flag("mapped more than once");
    seen.add(m.event);
    if (!ALLOWED_TYPES[m.step].includes(m.type)) flag(`${m.step} cannot have the type ${m.type}`);
    if (m.evidence.length === 0) flag("cites no records");
    for (const id of m.evidence) {
      const row = byId.get(id);
      if (!row) flag(`cites ${id}, which does not exist`);
      else if (row.event !== m.event) flag(`cites ${id}, which says "${row.event}"`);
    }
  }
  for (const name of new Set(rows.map((r) => r.event))) {
    if (!seen.has(name)) flags.push({ event: name, problem: "not mapped" });
  }
  for (const step of STEP_IDS) {
    for (const type of ALLOWED_TYPES[step]) {
      if (!draft.mapping.some((m) => m.step === step && m.type === type)) {
        flags.push({ event: null, problem: `nothing is mapped to ${step} ${type}` });
      }
    }
  }
  return flags;
}

export const toEventMap = (draft: MapDraft): EventMap =>
  Object.fromEntries(draft.mapping.map((m) => [m.event, { step: m.step, type: m.type }]));
