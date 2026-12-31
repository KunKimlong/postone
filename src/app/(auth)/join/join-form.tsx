"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AuthCard, Field, PasswordField, ProblemText, SubmitButton, textLink } from "../_components/form";
import { post, type AuthProblem } from "../_components/post";

export function JoinForm({ code, email, passwordMin }: { code: string; email: string; passwordMin: number }) {
  const t = useTranslations("auth");
  const language = useLocale();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<AuthProblem | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setProblem(null);
    const answer = await post<{ signedIn: boolean }>("/api/join", {
      code,
      name: String(form.get("name") ?? ""),
      password: String(form.get("password") ?? ""),
      language,
    });
    if (answer.ok) {
      window.location.assign(answer.data.signedIn ? "/app" : "/login");
      return;
    }
    setBusy(false);
    setProblem(answer.problem);
  }

  const link = (href: string) =>
    function LegalLink(chunks: React.ReactNode) {
      return (
        <a href={href} target="_blank" className={textLink}>
          {chunks}
        </a>
      );
    };

  return (
    <AuthCard title={t("join.title")} text={t("join.text")}>
      <p className="bg-muted -mt-2 rounded-lg px-3 py-2.5 font-semibold break-all">{email}</p>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        {/* Lets the phone save the password together with the email. */}
        <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
        <Field
          label={t("join.name")}
          placeholder={t("join.namePlaceholder")}
          name="name"
          autoComplete="name"
          maxLength={100}
          required
          autoFocus
        />
        <PasswordField
          label={t("password")}
          placeholder={t("join.passwordPlaceholder")}
          name="password"
          autoComplete="new-password"
          min={passwordMin}
          hint={t("passwordHint", { min: passwordMin })}
        />
        <ProblemText problem={problem} />
        <SubmitButton busy={busy}>{t("join.button")}</SubmitButton>
      </form>
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t.rich("join.terms", { terms: link("/terms"), privacy: link("/privacy") })}
      </p>
    </AuthCard>
  );
}
