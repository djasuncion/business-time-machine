"use client";

import { useEffect, useMemo, useState } from "react";
import { parseDraft, toEventMap } from "@/model/process-map";
import { buildSite, mayRun, refit, type SiteData } from "@/site/site";
import { warmWorkers } from "@/worker/protocol";
import { PredictionCheck } from "./prediction";
import { Records } from "./records";
import { WhatIf } from "./what-if";

export function Demo({ data }: { data: SiteData }) {
  const draftMap = useMemo(() => toEventMap(parseDraft(data.draft.rawOutput)), [data]);
  const [map, setMap] = useState(draftMap);
  const [confirmed, setConfirmed] = useState(false);
  const mapChanged = JSON.stringify(map) !== JSON.stringify(draftMap);
  const site = useMemo(() => buildSite(data, map), [data, map]);
  useEffect(() => {
    if (site.gate.open) warmWorkers();
  }, [site.gate.open]);
  const fitted = useMemo(() => {
    if (!mapChanged) return { fit: data.fit, problem: null };
    try {
      return { fit: refit(site.dev), problem: null };
    } catch {
      return { fit: null, problem: "This map leaves a step without enough records to measure. Move an event name back." };
    }
  }, [data, site, mapChanged]);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-8">
      <header className="py-10">
        <p className="inline-block border-2 border-ink bg-docket px-2 py-1 text-sm font-semibold">Demo data: invented company</p>
        <h1 className="mt-4 text-5xl font-bold sm:text-7xl">Business Time Machine</h1>
        <p className="mt-4 max-w-prose text-lg">
          Replay a month of orders at {site.dev.company.name}, an invented gift store, with and without automation. First the simulator has to prove it can
          predict what already happened.
        </p>
        {data.fixture && <p className="mt-4 border-2 border-ink p-2 font-semibold">Test fixture: weeks 3 and 4 on this build are made up.</p>}
      </header>
      <main>
        <Records
          data={data}
          site={site}
          map={map}
          mapChanged={mapChanged}
          confirmed={confirmed}
          onMove={(event, step, type) => {
            setMap({ ...map, [event]: { step, type } });
            setConfirmed(false);
          }}
          onConfirm={() => setConfirmed(true)}
          onReset={() => {
            setMap(draftMap);
            setConfirmed(false);
          }}
        />
        <PredictionCheck data={data} site={site} confirmed={confirmed} />
        {fitted.problem && <p className="docket my-6 p-4">{fitted.problem}</p>}
        {mayRun(site, confirmed) && fitted.fit && <WhatIf key={JSON.stringify(map)} data={data} site={site} fit={fitted.fit} mapChanged={mapChanged} />}
      </main>
      <footer className="perforated py-8 text-sm text-faded">
        Results are estimates. Invented data proves that the engine works, not that it predicts a real company. Everything runs in your browser; no AI is
        called.
      </footer>
    </div>
  );
}
