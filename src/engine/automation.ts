import type { StaffedStep } from "./simulate.ts";

export type Automation = {
  step: StaffedStep;
  target: "work" | "wait";
  coverage: number;
  timeMultiplier: number;
  failureRate: number;
  /** Extra staff minutes on top of normal time when it fails. */
  failureExtraMin: number;
};

export type AutomationId = "payment-check" | "proof-reminders" | "label-printing";

export const DEFAULT_AUTOMATIONS: Record<AutomationId, Automation> = {
  "payment-check": { step: "payment", target: "work", coverage: 0.8, timeMultiplier: 0.1, failureRate: 0.03, failureExtraMin: 20 },
  "proof-reminders": { step: "proof", target: "wait", coverage: 0.7, timeMultiplier: 0.5, failureRate: 0.05, failureExtraMin: 0 },
  "label-printing": { step: "pack", target: "work", coverage: 0.9, timeMultiplier: 0.7, failureRate: 0.04, failureExtraMin: 15 },
};

/** Minutes a step takes once the automation has or has not worked for this order. */
export function automatedMinutes(a: Automation, normalMin: number, coverageDraw: number, failureDraw: number): number {
  if (coverageDraw >= a.coverage) return normalMin;
  if (failureDraw < a.failureRate) return normalMin + a.failureExtraMin;
  return normalMin * a.timeMultiplier;
}
