"use client";

import { useState } from "react";
import { Field } from "@/components/form";
import { after, DAY, toLocalInput } from "@/lib/time";

export const MAX_DAYS_AHEAD = 60;

/** Date and time in Phnom Penh, wherever the phone is. The server checks the limits again. */
export function ScheduleInput(props: {
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [limits] = useState(() => {
    const now = new Date();
    return { min: toLocalInput(now), max: toLocalInput(after(now, MAX_DAYS_AHEAD * DAY)) };
  });
  return (
    <Field
      type="datetime-local"
      label={props.label}
      hint={props.hint}
      value={props.value}
      min={limits.min}
      max={limits.max}
      onChange={(e) => props.onChange(e.target.value)}
      className="max-w-72"
    />
  );
}
