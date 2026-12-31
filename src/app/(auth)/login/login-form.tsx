"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AuthCard, Field, PasswordField, ProblemText, SubmitButton, textLink } from "../_components/form";
import { HumanCheck, type HumanCheckHandle } from "../_components/human-check";
import { post, rememberLanguage, type AuthProblem } from "../_components/post";

type SignedIn = { twoFactorRedirect?: boolean; user?: { language?: string } };

export function LoginForm({ next }: { next: string }) {
  const t = useTranslations("auth");
  const [step, setStep] = useState<"password" | "app" | "backup">("password");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<AuthProblem | null>(null);
  const human = useRef<HumanCheckHandle>(null); // only on the first step

  async function send(path: string, body: Record<string, unknown>) {
    setBusy(true);
    setProblem(null);
    const answer = await post<SignedIn>(path, body, await human.current?.take());
    if (answer.ok && !answer.data?.twoFactorRedirect) {
      rememberLanguage(answer.data?.user?.language);
      window.location.assign(next); // a full load, so every screen sees the new session and language
      return;
    }
    setBusy(false);
    if (answer.ok) return setStep("app");
    setProblem(answer.problem);
    if (answer.problem.key === "codeExpired") setStep("password");
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    if (step === "password") {
      return void send("/api/auth/sign-in/email", { email: text("email"), password: String(form.get("password")) });
    }
    if (step === "app") {
      return void send("/api/auth/two-factor/verify-totp", { code: text("code").replace(/\s/g, "") });
    }
    void send("/api/auth/two-factor/verify-backup-code", { code: text("code") });
  }

  function change(to: typeof step) {
    setProblem(null);
    setStep(to);
  }

  if (step === "password") {
    return (
      <AuthCard title={t("login.title")}>
        <form key="password" onSubmit={submit} className="flex flex-col gap-4">
          <Field
            label={t("email")}
            placeholder="name@example.com"
            name="email"
            type="email"
            autoComplete="username"
            required
            autoFocus
          />
          <PasswordField
            label={t("password")}
            placeholder={t("passwordPlaceholder")}
            name="password"
            autoComplete="current-password"
          />
          <HumanCheck ref={human} />
          <ProblemText problem={problem} />
          <SubmitButton busy={busy}>{t("login.button")}</SubmitButton>
        </form>
        <Link href="/forgot-password" className={`${textLink} w-fit`}>
          {t("login.forgot")}
        </Link>
        <p className="text-muted-foreground text-sm">{t("login.invited")}</p>
      </AuthCard>
    );
  }

  const app = step === "app";
  return (
    <AuthCard title={t("code.title")} text={app ? t("code.text") : undefined}>
      <form key={step} onSubmit={submit} className="flex flex-col gap-4">
        <Field
          label={app ? t("code.label") : t("code.backupLabel")}
          placeholder={app ? "123456" : "aB3dE-fG7hK"}
          name="code"
          inputMode={app ? "numeric" : "text"}
          autoComplete="one-time-code"
          required
          autoFocus
        />
        <ProblemText problem={problem} />
        <SubmitButton busy={busy}>{t("code.button")}</SubmitButton>
      </form>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <button type="button" className={textLink} onClick={() => change(app ? "backup" : "app")}>
          {app ? t("code.useBackup") : t("code.useApp")}
        </button>
        <button type="button" className={textLink} onClick={() => change("password")}>
          {t("code.back")}
        </button>
      </div>
    </AuthCard>
  );
}
