"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Copy } from "lucide-react";
import { BigButton } from "@/components/actions";
import { ConfirmBox } from "@/components/confirm-box";
import { LoadFailed, LoadingRows } from "@/components/load-state";
import { ProblemAlert } from "@/components/problems";
import { Section } from "@/components/section";
import { api, problemOf } from "@/lib/api";
import type { AppsAnswer } from "@/lib/api-types";
import { useLoad } from "@/lib/use-load";
import { useWhen } from "@/lib/use-when";
import type { Problem } from "@/platforms";

/** Settings: the address for an app that reads the creator's posts (MCP), and the apps that may read now. */
export function AppsSection() {
  const t = useTranslations("apps");
  const { state, reload } = useLoad<AppsAnswer>("/api/apps");
  return (
    <Section title={t("title")}>
      <div className="flex flex-col gap-2 text-[15px] leading-relaxed">
        <p>{t("intro")}</p>
        <p className="font-semibold">{t("only")}</p>
      </div>
      {state.status === "error" && <LoadFailed problem={state.problem} onRetry={reload} />}
      {state.status === "loading" && <LoadingRows rows={2} />}
      {state.status === "ready" && (
        <>
          {state.data.address ? (
            <HowTo address={state.data.address} onlyThisComputer={state.data.onlyThisComputer} />
          ) : (
            <p className="text-muted-foreground text-[15px]">{t("notPossible")}</p>
          )}
          <ConnectedApps apps={state.data.apps} reload={reload} />
        </>
      )}
    </Section>
  );
}

function HowTo({ address, onlyThisComputer }: { address: string; onlyThisComputer: boolean }) {
  const t = useTranslations("apps");
  const [copied, setCopied] = useState(false);
  return (
    <ol className="flex list-decimal flex-col gap-3 pl-5 text-[15px] leading-relaxed">
      <li>
        {t("step1")}
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            readOnly
            value={address}
            aria-label={t("address")}
            onFocus={(e) => e.currentTarget.select()}
            className="border-input bg-card focus-visible:ring-ring min-h-11 min-w-0 flex-1 basis-60 rounded-lg border px-3 text-[15px] outline-none focus-visible:ring-3"
          />
          <BigButton
            variant="secondary"
            // Without permission to copy, the creator can still select the address.
            onClick={() =>
              navigator.clipboard?.writeText(address).then(
                () => setCopied(true),
                () => {},
              )
            }
          >
            <Copy aria-hidden="true" />
            {t("copy")}
          </BigButton>
        </div>
        <p role="status" className="text-live mt-1 text-sm font-semibold empty:hidden">
          {copied && t("copied")}
        </p>
        {onlyThisComputer && <p className="text-muted-foreground mt-1 text-sm">{t("onlyThisComputer")}</p>}
      </li>
      <li>{t("step2")}</li>
      <li>{t("step3")}</li>
    </ol>
  );
}

function ConnectedApps({ apps, reload }: { apps: AppsAnswer["apps"]; reload: () => Promise<void> }) {
  const t = useTranslations("apps");
  const tCommon = useTranslations("common");
  const when = useWhen();
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState<Problem | null>(null);

  async function remove(id: string, name: string) {
    setBusy(true);
    setProblem(null);
    try {
      await api(`/api/apps/${encodeURIComponent(id)}`, { method: "DELETE" });
      setAsking(null);
      setMessage(t("removed", { name }));
      await reload();
    } catch (e) {
      setProblem(problemOf(e));
    }
    setBusy(false);
  }

  return (
    <>
      {apps.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-[15px] font-bold">{t("connected")}</h3>
          <ul className="divide-border flex flex-col divide-y">
            {apps.map((app) => {
              const name = app.name || app.site || t("thisComputer");
              return (
                <li key={app.id} className="flex flex-col gap-3 py-3">
                  <div className="flex items-center gap-3">
                    <div className="flex min-w-0 flex-1 flex-col text-[15px] leading-snug">
                      <span className="font-semibold break-words">{name}</span>
                      <span className="text-muted-foreground text-sm break-all">
                        {app.site ?? t("thisComputer")} · {t("since", { date: when.day(app.since) })}
                      </span>
                    </div>
                    {asking !== app.id && (
                      <BigButton
                        variant="outline"
                        aria-label={t("removeName", { name })}
                        onClick={() => {
                          setMessage("");
                          setAsking(app.id);
                        }}
                      >
                        {t("remove")}
                      </BigButton>
                    )}
                  </div>
                  {asking === app.id && (
                    <ConfirmBox
                      text={t("removeAsk", { name })}
                      yes={t("removeYes")}
                      no={tCommon("cancel")}
                      busy={busy}
                      onYes={() => void remove(app.id, name)}
                      onNo={() => setAsking(null)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <ProblemAlert problem={problem} />
      <p role="status" className="text-live text-[15px] font-semibold empty:hidden">
        {message}
      </p>
    </>
  );
}
