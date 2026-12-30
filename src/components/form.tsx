"use client";

import { useId } from "react";
import { Check } from "lucide-react";
import { cn } from "cn";

export const inputClass =
  "border-input bg-card focus-visible:border-ring focus-visible:ring-ring min-h-12 w-full rounded-lg border px-3.5 text-base outline-none focus-visible:ring-2";

/** The real input lies over the whole tile, so every tap, key and screen reader works as usual. */
export const coverInput =
  "absolute inset-0 size-full cursor-pointer appearance-none opacity-0 disabled:cursor-not-allowed";

export function Field({
  label,
  hint,
  className,
  ...input
}: { label: string; hint?: string } & Omit<React.ComponentProps<"input">, "id">) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <input
        id={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={cn(inputClass, className)}
        {...input}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-muted-foreground text-sm">
          {hint}
        </p>
      )}
    </div>
  );
}

/** One line to tick. The whole line can be tapped. */
export function Choice({
  label,
  hint,
  className,
  ...input
}: { label: React.ReactNode; hint?: string } & Omit<React.ComponentProps<"input">, "type" | "id">) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex min-h-11 cursor-pointer items-start gap-3 py-2.5 text-[15px] leading-relaxed has-disabled:cursor-not-allowed has-disabled:opacity-60",
        className,
      )}
    >
      <input
        id={id}
        type="checkbox"
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="accent-primary mt-0.5 size-5 shrink-0"
        {...input}
      />
      <span className="flex min-w-0 flex-col">
        <span className="break-words">{label}</span>
        {hint && (
          <span id={`${id}-hint`} className="text-muted-foreground text-sm">
            {hint}
          </span>
        )}
      </span>
    </label>
  );
}

/** A question with its answers next to each other. Nothing is chosen until the creator chooses. */
export function Choices<T extends string>({
  title,
  hint,
  options,
  value,
  onChange,
}: {
  title: string;
  hint?: string;
  options: { value: T; label: string; disabled?: boolean }[];
  value: T | "";
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="flex flex-col">
      <legend className="text-sm font-semibold">{title}</legend>
      {hint && <p className="text-muted-foreground text-sm">{hint}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            className="border-input has-checked:border-primary has-checked:bg-secondary has-checked:text-secondary-foreground has-focus-visible:ring-ring relative inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3.5 py-2 text-[15px] leading-snug font-semibold has-focus-visible:ring-2 has-disabled:opacity-50"
          >
            <input
              type="radio"
              name={name}
              disabled={o.disabled}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className={coverInput}
            />
            {value === o.value && <Check className="size-4 shrink-0" strokeWidth={3} aria-hidden="true" />}
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Two or three big answers that share one line. One is always chosen. */
export function Segments<T extends string>({
  title,
  options,
  value,
  onChange,
}: {
  title: string;
  options: { value: T; label: string; icon: React.ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="sr-only">{title}</legend>
      <div className="bg-background border-border flex gap-1 rounded-lg border p-1">
        {options.map((o) => (
          <label
            key={o.value}
            className="text-muted-foreground has-checked:bg-foreground has-checked:text-card has-focus-visible:ring-ring relative flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md px-2 py-1.5 text-center text-[15px] leading-snug font-semibold has-focus-visible:ring-2 [&_svg]:size-[18px] [&_svg]:shrink-0"
          >
            <input
              type="radio"
              name={name}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className={coverInput}
            />
            {o.icon}
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
