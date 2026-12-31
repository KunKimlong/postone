"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AuthCard, Field, ProblemText, SubmitButton, textLink } from "../_components/form";
import { HumanCheck, type HumanCheckHandle } from "../_components/human-check";
import { post, type AuthProblem } from "../_components/post";

export function ForgotForm() {
  const t = useTranslations("auth");
  const [state, setState] = useState<"form" | "busy" | "sent">("form");
  const [problem, setProblem] = useState<AuthProblem | null>(null);
  const human = useRef<HumanCheckHandle>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    setState("busy");
    setProblem(null);
    const answer = await post("/api/auth/request-password-reset", { email }, await human.current?.take());
    setState(answer.ok ? "sent" : "form");
    if (!answer.ok) setProblem(answer.problem);
  }

  const back = (
    <Link href="/login" className={`${textLink} w-fit`}>
      {t("forgot.back")}
    </Link>
  );
  // The same answer for every address, so nobody can find out who has an account.
  if (state === "sent") {
    return (
      <AuthCard title={t("forgot.sentTitle")} text={t("forgot.sentText")}>
        {back}
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t("forgot.title")} text={t("forgot.text")}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <Field
          label={t("email")}
          placeholder="name@example.com"
          name="email"
          type="email"
          autoComplete="username"
          required
          autoFocus
        />
        <HumanCheck ref={human} />
        <ProblemText problem={problem} />
        <SubmitButton busy={state === "busy"}>{t("forgot.button")}</SubmitButton>
      </form>
      {back}
    </AuthCard>
  );
}
