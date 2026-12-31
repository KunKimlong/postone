"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AuthCard, PasswordField, ProblemText, SubmitButton, textLink } from "../_components/form";
import { post, type AuthProblem } from "../_components/post";

export function ResetForm({ token, passwordMin }: { token: string; passwordMin: number }) {
  const t = useTranslations("auth");
  const [state, setState] = useState<"form" | "busy" | "done" | "bad">(token ? "form" : "bad");
  const [problem, setProblem] = useState<AuthProblem | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const newPassword = String(new FormData(e.currentTarget).get("password") ?? "");
    setState("busy");
    setProblem(null);
    const answer = await post("/api/auth/reset-password", { token, newPassword });
    if (answer.ok) return setState("done");
    if (answer.problem.key === "linkInvalid") return setState("bad");
    setProblem(answer.problem);
    setState("form");
  }

  if (state === "done") {
    return (
      <AuthCard title={t("reset.doneTitle")} text={t("reset.doneText")}>
        <Link href="/login" className={`${textLink} w-fit`}>
          {t("reset.logIn")}
        </Link>
      </AuthCard>
    );
  }
  if (state === "bad") {
    return (
      <AuthCard title={t("reset.title")} text={t("reset.badText")}>
        <Link href="/forgot-password" className={`${textLink} w-fit`}>
          {t("reset.again")}
        </Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t("reset.title")}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <PasswordField
          label={t("newPassword")}
          placeholder={t("newPasswordPlaceholder")}
          name="password"
          autoComplete="new-password"
          min={passwordMin}
          hint={t("passwordHint", { min: passwordMin })}
        />
        <ProblemText problem={problem} />
        <SubmitButton busy={state === "busy"}>{t("reset.button")}</SubmitButton>
      </form>
    </AuthCard>
  );
}
