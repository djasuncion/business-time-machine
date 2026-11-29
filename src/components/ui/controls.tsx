import { useId, type ButtonHTMLAttributes, type ReactNode } from "react";

export function Button({ className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`min-h-11 border-2 border-ink bg-docket px-4 font-head text-lg font-semibold hover:bg-ink hover:text-docket disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-docket disabled:hover:text-ink ${className}`}
      {...props}
    />
  );
}

export function Section({ id, number, title, children }: { id: string; number: number; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="perforated py-10">
      <h2 id={`${id}-title`} className="mb-5 text-3xl font-bold sm:text-4xl">
        <span aria-hidden="true" className="mr-3 inline-block border-2 border-ink px-2 text-2xl">
          {number}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Keeps what the viewer types until it is a usable number, then reports it. */
export function NumberField({
  label,
  unit,
  value,
  source,
  edited,
  min,
  max,
  step,
  onChange,
  onReset,
  whole = false,
}: {
  label: string;
  unit: string;
  value: number;
  source: string;
  edited: boolean;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  onReset: () => void;
  whole?: boolean;
}) {
  const id = useId();
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 border-b border-rule py-2">
      <label htmlFor={id}>
        {label} <span className="text-faded">({unit})</span>
      </label>
      <input
        id={id}
        type="number"
        className="h-11 w-28 border-2 border-ink bg-docket px-2 text-right"
        defaultValue={Number(value.toFixed(4))}
        key={value}
        min={min}
        max={max}
        step={step}
        onBlur={(e) => {
          const typed = e.currentTarget.valueAsNumber;
          const next = whole ? Math.round(typed) : typed;
          if (whole && Number.isFinite(next)) e.currentTarget.value = String(next);
          if (Number.isFinite(next) && next >= min && next <= max) {
            if (next !== Number(value.toFixed(4))) onChange(next);
          } else e.currentTarget.value = String(Number(value.toFixed(4)));
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <p className="col-span-2 flex min-h-6 items-center justify-between gap-2 text-sm text-faded">
        <span>{edited ? "Edited by you" : source}</span>
        {edited && (
          <button type="button" className="min-h-11 px-2 font-semibold text-ink underline" aria-label={`Reset ${label}`} onClick={onReset}>
            Reset
          </button>
        )}
      </p>
    </div>
  );
}
