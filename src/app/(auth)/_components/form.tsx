"use client";

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { AuthProblem } from "./post";

// placeholder:py-2: without it, the browser cuts off the lowest part of Khmer letters.
const inputClass =
  "h-12 w-full rounded-lg border border-input bg-card px-3 text-base outline-none placeholder:py-2 placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring";

export const textLink = "text-foreground font-semibold underline underline-offset-4";

export function AuthCard({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  return (
    <Card className="gap-5 px-6 py-7 text-[15px]">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {text && <p className="text-muted-foreground leading-relaxed">{text}</p>}
      </div>
      {children}
    </Card>
  );
}

export function Field({
  label,
  hint,
  ...input
}: { label: string; hint?: string } & Omit<React.ComponentProps<"input">, "id" | "className">) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <input id={id} className={inputClass} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {hint && (
        <p id={`${id}-hint`} className="text-muted-foreground text-sm">
          {hint}
        </p>
      )}
    </div>
  );
}

export function PasswordField(props: {
  label: string;
  hint?: string;
  placeholder: string;
  name: string;
  autoComplete: string;
  min?: number;
}) {
  const t = useTranslations("auth");
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {props.label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={props.name}
          type={visible ? "text" : "password"}
          autoComplete={props.autoComplete}
          placeholder={props.placeholder}
          minLength={props.min}
          maxLength={128}
          required
          aria-describedby={props.hint ? `${id}-hint` : undefined}
          className={`${inputClass} pr-24`}
        />
        <button
          type="button"
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
          className="text-muted-foreground absolute inset-y-0 right-0 rounded-lg px-4 text-sm font-semibold"
        >
          {visible ? t("hide") : t("show")}
        </button>
      </div>
      {props.hint && (
        <p id={`${id}-hint`} className="text-muted-foreground text-sm">
          {props.hint}
        </p>
      )}
    </div>
  );
}

export function SubmitButton({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  const t = useTranslations("auth");
  return (
    <Button type="submit" size="lg" className="h-12 w-full text-base font-bold" disabled={busy}>
      {busy && <Loader2 className="size-5 animate-spin" aria-hidden="true" />}
      {busy ? t("wait") : children}
    </Button>
  );
}

export function ProblemText({ problem }: { problem: AuthProblem | null }) {
  const t = useTranslations("auth.problems");
  if (!problem) return null;
  const key = problem.key as Parameters<typeof t>[0];
  return (
    <p role="alert" className="text-failed text-sm font-semibold">
      {t.has(key) ? t(key, problem.values) : t("somethingWrong")}
    </p>
  );
}
