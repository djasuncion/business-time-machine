import { toWork, type Calendar } from "../engine/calendar.ts";
import { normalCdf, normalInv } from "../engine/random.ts";
import type { StaffedStep } from "../engine/simulate.ts";
import type { OrderTimeline } from "./timeline.ts";

export type FittedDuration = { meanMin: number; sigma: number; n: number; censored: number };
export type Fit = {
  work: Record<StaffedStep, FittedDuration>;
  customerWait: FittedDuration;
  changesRate: number;
  answers: number;
};

const pdf = (z: number): number => Math.exp(-(z * z) / 2) / Math.sqrt(2 * Math.PI);
/** Lognormal fit by EM. Censored values are known only to be at least that long. */
export function fitLognormal(values: readonly number[], censored: readonly number[] = []): FittedDuration {
  const logs = values.filter((v) => v > 0).map(Math.log);
  if (logs.length < 2) throw new Error("need at least two positive durations to fit");
  const n = logs.length + censored.length;
  const sum = logs.reduce((a, b) => a + b, 0);
  const sumSq = logs.reduce((a, b) => a + b * b, 0);
  let mu = sum / logs.length;
  let sigma = Math.sqrt(Math.max(sumSq / logs.length - mu * mu, 1e-6));
  for (let iter = 0; censored.length > 0 && iter < 200; iter++) {
    let s1 = sum;
    let s2 = sumSq;
    for (const c of censored) {
      const z = (Math.log(Math.max(c, 1e-6)) - mu) / sigma;
      const hazard = z > 6 ? z : pdf(z) / normalCdf(-z);
      const mean = mu + sigma * hazard;
      const variance = sigma * sigma * Math.max(1 + z * hazard - hazard * hazard, 0);
      s1 += mean;
      s2 += variance + mean * mean;
    }
    mu = s1 / n;
    sigma = Math.sqrt(Math.max(s2 / n - mu * mu, 1e-6));
  }
  return { meanMin: Math.exp(mu + (sigma * sigma) / 2), sigma, n, censored: censored.length };
}

export function fitModel(timelines: Iterable<OrderTimeline>, calendar: Calendar, cutoffMin: number): Fit {
  const work: Record<StaffedStep, number[]> = { payment: [], stock: [], proof: [], pack: [] };
  const waits: number[] = [];
  const openWaits: number[] = [];
  let answers = 0;
  let changes = 0;
  for (const { events } of timelines) {
    events.forEach((e, i) => {
      if (e.type === "approved" || e.type === "changes") {
        answers++;
        if (e.type === "changes") changes++;
      }
      const prev = events[i - 1];
      if (prev && !prev.imputed && !e.imputed && prev.step === e.step) {
        if (prev.type === "start" && (e.type === "done" || e.type === "sent")) {
          work[e.step as StaffedStep].push(toWork(calendar, e.atMin) - toWork(calendar, prev.atMin));
        }
        if (prev.type === "sent" && (e.type === "approved" || e.type === "changes")) waits.push(e.atMin - prev.atMin);
      }
    });
    const last = events.at(-1);
    if (last?.type === "sent" && !last.imputed) openWaits.push(cutoffMin - last.atMin);
  }
  if (answers === 0) throw new Error("no customer answers to fit");
  return {
    work: {
      payment: fitLognormal(work.payment),
      stock: fitLognormal(work.stock),
      proof: fitLognormal(work.proof),
      pack: fitLognormal(work.pack),
    },
    customerWait: fitLognormal(waits, openWaits),
    changesRate: changes / answers,
    answers,
  };
}

/** One plausible set of fitted values, so ranges include not knowing them exactly. */
export function drawFit(fit: Fit, uniform: (slot: number) => number): { work: Record<StaffedStep, { meanMin: number; sigma: number }>; customerWait: { meanMin: number; sigma: number }; changesRate: number } {
  const vary = (d: FittedDuration, slot: number) => ({
    meanMin: d.meanMin * Math.exp((d.sigma / Math.sqrt(d.n)) * normalInv(uniform(slot))),
    sigma: d.sigma,
  });
  const p = fit.changesRate;
  const changes = p + Math.sqrt((p * (1 - p)) / fit.answers) * normalInv(uniform(5));
  return {
    work: { payment: vary(fit.work.payment, 0), stock: vary(fit.work.stock, 1), proof: vary(fit.work.proof, 2), pack: vary(fit.work.pack, 3) },
    customerWait: vary(fit.customerWait, 4),
    changesRate: Math.min(Math.max(changes, 0), 0.9),
  };
}
