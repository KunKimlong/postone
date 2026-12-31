"use client";

import { useState } from "react";
import Link from "next/link";
import { KeyRound, LogOut, ShieldCheck, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { BigButton, BigLink } from "@/components/actions";
import { AppsSection } from "@/components/app/apps-section";
import { Field } from "@/components/form";
import { LanguageSwitch } from "@/components/language-switch";
import { ProblemAlert } from "@/components/problems";
import { Screen, Section } from "@/components/section";
import { api, problemOf } from "@/lib/api";
import type { MeAnswer } from "@/lib/api-types";
import { useWhen } from "@/lib/use-when";
import type { Problem } from "@/platforms";

const PASSWORD_MIN = 10;

export function SettingsScreen({ me }: { me: MeAnswer }) {
  const t = useTranslations("settings");
  const tSite = useTranslations("site");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [deleted, setDeleted] = useState(false);
  const when = useWhen();

  async function logOut() {
    setProblem(null);
    try {
      await api("/api/auth/sign-out", { method: "POST", json: {} });
      // A full load, so nothing of this creator stays in the memory of the browser tab.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    } catch (e) {
      setProblem(problemOf(e));
    }
  }

  if (deleted) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p role="status" className="text-lg leading-relaxed font-semibold">
          {t("deleteDone")}
        </p>
        <Link href="/" className="flex min-h-11 items-center font-semibold underline underline-offset-4">
          {t("deleteHome")}
        </Link>
      </div>
    );
  }

  const access = !me.accessEndsAt
    ? t("accessNoLimit")
    : t(!me.hasAccess ? "accessEnded" : me.paid ? "accessPaid" : "accessTrial", { date: when.day(me.accessEndsAt) });

  return (
    <Screen title={t("title")}>
      <ProblemAlert problem={problem} />
      <Section title={t("account")}>
        <p className="text-[15px] leading-relaxed break-words">
          <strong>{me.name}</strong>
          <br />
          {me.email}
        </p>
        <p className="text-muted-foreground text-[15px] leading-relaxed">{access}</p>
        <div className="flex flex-wrap gap-2">
          <BigButton variant="outline" onClick={logOut}>
            <LogOut aria-hidden="true" />
            {t("logOut")}
          </BigButton>
          {me.isAdmin && (
            <BigLink href="/admin" variant="outline">
              <ShieldCheck aria-hidden="true" />
              {t("admin")}
            </BigLink>
          )}
        </div>
      </Section>
      <LanguageSection onProblem={setProblem} />
      <PasswordSection />
      <AppsSection />
      <DeleteSection onDeleted={() => setDeleted(true)} />
      <p className="flex flex-wrap gap-x-5 text-[15px]">
        {(["privacy", "terms"] as const).map((page) => (
          <Link
            key={page}
            href={`/${page}`}
            className="flex min-h-11 items-center font-semibold underline underline-offset-4"
          >
            {tSite(page)}
          </Link>
        ))}
      </p>
    </Screen>
  );
}

function LanguageSection({ onProblem }: { onProblem: (p: Problem | null) => void }) {
  const t = useTranslations("settings");
  const tCommon = useTranslations("common");
  return (
    <Section title={tCommon("language")}>
      <div className="self-start">
        <LanguageSwitch
          onChosen={(language) => {
            onProblem(null);
            api("/api/me", { method: "PATCH", json: { language } }).catch((e) => onProblem(problemOf(e)));
          }}
        />
      </div>
      <p className="text-muted-foreground text-sm">{t("languageHint")}</p>
    </Section>
  );
}

function PasswordSection() {
  const t = useTranslations("settings");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const element = e.currentTarget;
    const form = new FormData(element);
    setBusy(true);
    setDone(false);
    setProblem(null);
    try {
      await api("/api/auth/change-password", {
        method: "POST",
        json: {
          currentPassword: String(form.get("current")),
          newPassword: String(form.get("new")),
          revokeOtherSessions: true,
        },
      });
      element.reset();
      setDone(true);
    } catch (error) {
      setProblem(problemOf(error));
    }
    setBusy(false);
  }

  return (
    <Section title={t("password")}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field
          label={t("currentPassword")}
          placeholder={t("currentPasswordPlaceholder")}
          name="current"
          type="password"
          autoComplete="current-password"
          required
        />
        <Field
          label={t("newPassword")}
          hint={t("passwordHint")}
          placeholder={t("newPasswordPlaceholder")}
          name="new"
          type="password"
          autoComplete="new-password"
          minLength={PASSWORD_MIN}
          maxLength={128}
          required
        />
        <ProblemAlert problem={problem} />
        <p role="status" className="text-live text-[15px] font-semibold empty:hidden">
          {done && t("passwordDone")}
        </p>
        <BigButton type="submit" className="self-start" disabled={busy}>
          <KeyRound aria-hidden="true" />
          {t("passwordSave")}
        </BigButton>
      </form>
    </Section>
  );
}

function DeleteSection({ onDeleted }: { onDeleted: () => void }) {
  const t = useTranslations("settings");
  const tCommon = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password"));
    setBusy(true);
    setProblem(null);
    try {
      await api("/api/me", { method: "DELETE", json: { password } });
      onDeleted();
    } catch (error) {
      setProblem(problemOf(error));
      setBusy(false);
    }
  }

  return (
    <Section title={t("delete")}>
      <p className="text-[15px] leading-relaxed">{t("deleteIntro")}</p>
      {open ? (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field
            label={t("deletePassword")}
            placeholder={t("deletePasswordPlaceholder")}
            name="password"
            type="password"
            autoComplete="current-password"
            required
            autoFocus
          />
          <ProblemAlert problem={problem} />
          <div className="flex flex-wrap gap-2">
            <BigButton type="submit" variant="destructive" disabled={busy}>
              <Trash2 aria-hidden="true" />
              {t("deleteYes")}
            </BigButton>
            <BigButton variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              {tCommon("cancel")}
            </BigButton>
          </div>
        </form>
      ) : (
        <BigButton variant="destructive" className="self-start" onClick={() => setOpen(true)}>
          <Trash2 aria-hidden="true" />
          {t("deleteStart")}
        </BigButton>
      )}
    </Section>
  );
}
