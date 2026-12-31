"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { BigButton } from "@/components/actions";
import { AuthCard, ProblemText } from "../_components/form";
import { post, type AuthProblem } from "../_components/post";

type App = { name: string; site: string | null; sendsTo: string | null };

export function AllowForm({ app, email }: { app: App; email: string }) {
  const t = useTranslations("auth.app");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<AuthProblem | null>(null);

  async function answer(accept: boolean) {
    setBusy(true);
    setProblem(null);
    // The question of the app is in the address of this page, signed, so it can't be changed on the way.
    const res = await post<{ url?: string }>("/api/auth/oauth2/consent", {
      accept,
      oauth_query: window.location.search.slice(1),
    });
    if (res.ok && res.data.url) return window.location.assign(res.data.url);
    setBusy(false);
    setProblem(res.ok ? { key: "somethingWrong" } : res.problem);
  }

  return (
    <AuthCard title={t("title")}>
      <p className="text-[15px] leading-relaxed break-words">
        {t("asks", { name: app.name || app.site || t("computer"), email })}
      </p>
      {/* The app chose its name itself. Its addresses show who it really is. */}
      <dl className="bg-secondary flex flex-col gap-2 rounded-lg p-4 text-[15px]">
        {(["site", "sendsTo"] as const).map((key) => (
          <div key={key} className="flex flex-wrap justify-between gap-x-4">
            <dt className="text-muted-foreground">{t(key)}</dt>
            <dd className="font-semibold break-all">{app[key] ?? t("computer")}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-2 text-[15px] leading-relaxed">
        <p className="font-bold">{t("can")}</p>
        <ul className="flex flex-col gap-1.5">
          {(["canPosts", "canAccounts", "canNumbers"] as const).map((key) => (
            <li key={key} className="flex gap-2">
              <Check className="text-live mt-1 size-4 shrink-0" aria-hidden="true" />
              {t(key)}
            </li>
          ))}
        </ul>
        <p className="font-semibold">{t("cannot")}</p>
        <p className="text-muted-foreground text-sm">{t("leaves")}</p>
      </div>
      <p className="bg-action-bg text-action rounded-lg px-4 py-3 text-[15px] leading-relaxed font-semibold">
        {t("careful")}
      </p>
      <ProblemText problem={problem} />
      <div className="flex flex-wrap gap-2">
        <BigButton onClick={() => void answer(true)} disabled={busy}>
          {t("allow")}
        </BigButton>
        <BigButton variant="outline" onClick={() => void answer(false)} disabled={busy}>
          {t("deny")}
        </BigButton>
      </div>
    </AuthCard>
  );
}
