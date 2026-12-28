"use client";

import type { StageId } from "@/lib/schema";
import { STAGE_LABEL } from "@/lib/time";

export function Picker<T extends string>({ name, legend, value, options, onChange }: {
  name: string;
  legend: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (id: T) => void;
}) {
  return (
    <fieldset className="picker">
      <legend>{legend}</legend>
      <div className="set">
        {options.map(([id, label]) => (
          <label key={id}>
            <input type="radio" name={name} value={id} checked={value === id} onChange={() => onChange(id)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function StagePicker({ value, options, onChange }: { value: StageId; options: readonly StageId[]; onChange: (id: StageId) => void }) {
  return <Picker name="stage" legend="Who needs to connect?" value={value} options={options.map((id) => [id, STAGE_LABEL[id]] as const)} onChange={onChange} />;
}
