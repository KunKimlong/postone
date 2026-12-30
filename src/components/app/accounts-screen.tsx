"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { CircleCheck, Lock } from "lucide-react";
import { BigButton } from "@/components/actions";
import { AccountStatus } from "@/components/badges";
import { ConfirmBox } from "@/components/confirm-box";
import { Choice } from "@/components/form";
import { LoadFailed, LoadingRows } from "@/components/load-state";
import { PlatformLogo } from "@/components/platform-logo";
import { ProblemAlert } from "@/components/problems";
import { panel, Screen } from "@/components/section";
import { TelegramConnect } from "@/components/app/telegram-connect";
import { api, problemOf } from "@/lib/api";
import type { AccountsAnswer, AccountView } from "@/lib/api-types";
import { useLoad } from "@/lib/use-load";
import { PLATFORM_NAMES, PLATFORMS, type Platform, type Problem } from "@/platforms";

/** What /api/connect can say when connecting didn't work. Anything else in the address is ignored. */
const CONNECT_PROBLEMS = [
  "connectAgain",
  "connectCancelled",
  "connectPermission",
  "connectNoChannel",
  "connectNoPage",
  "noAccess",
  "notConfigured",
  "partnerDown",
  "serverError",
];

/** After connecting, the platform sends the creator back here with an answer in the address. */
export function AccountsScreen({ justConnected, connectProblem }: { justConnected: boolean; connectProblem?: string }) {
  const t = useTranslations("accounts");
  const { state, reload } = useLoad<AccountsAnswer>("/api/accounts");
  const [opening, setOpening] = useState<Platform | null>(null);
  const [problem, setProblem] = useState<Problem | null>(
    connectProblem && CONNECT_PROBLEMS.includes(connectProblem) ? { key: connectProblem } : null,
  );
  const [message, setMessage] = useState(justConnected ? t("connected") : "");

  useEffect(() => {
    window.history.replaceState(null, "", "/app/accounts"); // a reload doesn't show the old answer again
  }, []);

  async function connect(platform: Platform) {
    setOpening(platform);
    setProblem(null);
    setMessage("");
    try {
      const { url } = await api<{ url: string }>("/api/accounts/connect", { method: "POST", json: { platform } });
      window.location.assign(url);
    } catch (e) {
      setProblem(problemOf(e));
      setOpening(null);
    }
  }

  function changed(text: string) {
    setProblem(null);
    setMessage(text);
    void reload();
  }

  return (
    <Screen title={t("title")}>
      <p className="text-muted-foreground -mt-2 text-[15px] leading-relaxed">{t("intro")}</p>
      <ProblemAlert problem={problem} />
      <p
        role="status"
        className="text-live bg-live-bg flex items-center gap-2 rounded-lg px-4 py-3 text-[15px] font-semibold empty:hidden"
      >
        {message && <CircleCheck className="size-5 shrink-0" aria-hidden="true" />}
        {message}
      </p>
      {state.status === "error" && <LoadFailed problem={state.problem} onRetry={reload} />}
      {state.status === "loading" && <LoadingRows rows={4} />}
      {state.status === "ready" && (
        <>
          <ul className={`${panel} divide-border flex flex-col divide-y`}>
            {PLATFORMS.map((platform) => (
              <PlatformItem
                key={platform}
                platform={platform}
                own={state.data.accounts.filter((a) => a.platform === platform && a.status !== "DISCONNECTED")}
                ready={state.data.connectable.includes(platform)}
                onlyPrivate={platform === "tiktok" && state.data.tiktokOnlyPrivate}
                opening={opening}
                onConnect={() => void connect(platform)}
                onChanged={changed}
                onProblem={setProblem}
                reload={reload}
              />
            ))}
          </ul>
          <p className="text-muted-foreground flex gap-2.5 text-sm leading-relaxed">
            <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {t("how")}
          </p>
        </>
      )}
    </Screen>
  );
}

function PlatformItem(props: {
  platform: Platform;
  own: AccountView[];
  ready: boolean;
  onlyPrivate: boolean;
  opening: Platform | null;
  onConnect: () => void;
  onChanged: (message: string) => void;
  onProblem: (p: Problem | null) => void;
  reload: () => Promise<void>;
}) {
  const t = useTranslations("accounts");
  const { platform, own, ready } = props;
  const [addingBot, setAddingBot] = useState(false);
  const name = PLATFORM_NAMES[platform];
  const again = own.some((a) => a.status === "NEEDS_RECONNECT");
  const key = again ? "connectAgain" : own.length ? "connectAnother" : "connect";
  const note = props.onlyPrivate ? t("tiktokOnlyPrivate") : platform === "facebook" ? t("pagesOnly") : null;
  return (
    <li className="flex flex-col gap-4 p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <PlatformLogo platform={platform} />
        <div className="flex min-w-0 flex-1 flex-col leading-snug">
          <h2 className="font-bold">{name}</h2>
          {!own.length && (
            <p className="text-muted-foreground text-sm">{ready ? t("notYet") : t("notConfigured", { name })}</p>
          )}
        </div>
        {!addingBot && (
          <BigButton
            variant={again || !own.length ? "secondary" : "outline"}
            aria-label={t(key, { name })}
            onClick={() => (platform === "telegram" ? setAddingBot(true) : props.onConnect())}
            disabled={props.opening !== null || !ready}
          >
            {props.opening === platform ? t("opening") : t(`${key}Short`)}
          </BigButton>
        )}
      </div>
      {platform === "facebook" && own.length > 0 && (
        <Pages pages={own} onProblem={props.onProblem} reload={props.reload} />
      )}
      {own
        .filter((a) => a.inUse)
        .map((account) => (
          <AccountRow
            key={account.id}
            account={account}
            onProblem={props.onProblem}
            onDisconnected={() => props.onChanged(t("disconnected", { name: account.name }))}
          />
        ))}
      {addingBot && (
        <TelegramConnect
          onCancel={() => setAddingBot(false)}
          onConnected={() => {
            setAddingBot(false);
            props.onChanged(t("connected"));
          }}
        />
      )}
      {ready && note && <p className="text-muted-foreground text-sm leading-relaxed sm:pl-13">{note}</p>}
    </li>
  );
}

function AccountRow({
  account,
  onProblem,
  onDisconnected,
}: {
  account: AccountView;
  onProblem: (p: Problem | null) => void;
  onDisconnected: () => void;
}) {
  const t = useTranslations("accounts");
  const tCommon = useTranslations("common");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  async function disconnect() {
    setBusy(true);
    onProblem(null);
    try {
      await api(`/api/accounts/${account.id}`, { method: "DELETE" });
      setAsking(false);
      onDisconnected();
    } catch (e) {
      onProblem(problemOf(e));
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-3 sm:pl-13">
      <div className="bg-background flex items-center gap-3 rounded-lg py-1.5 pr-1.5 pl-4">
        <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5 py-1 leading-snug sm:flex-row sm:items-center sm:gap-3">
          <span className="min-w-0 text-[15px] font-semibold break-words">{account.name}</span>
          <AccountStatus account={account} />
        </div>
        {!asking && (
          <BigButton
            variant="ghost"
            className="text-muted-foreground px-3 text-sm font-semibold"
            onClick={() => setAsking(true)}
            aria-label={t("disconnectName", { name: account.name })}
          >
            {t("disconnect")}
          </BigButton>
        )}
      </div>
      {asking && (
        <ConfirmBox
          text={t("disconnectAsk", { name: account.name })}
          yes={t("disconnectYes")}
          no={tCommon("cancel")}
          busy={busy}
          onYes={disconnect}
          onNo={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/** One Facebook log in can bring several Pages. The creator ticks the ones to use. */
function Pages({
  pages,
  onProblem,
  reload,
}: {
  pages: AccountView[];
  onProblem: (p: Problem | null) => void;
  reload: () => Promise<void>;
}) {
  const t = useTranslations("accounts");
  const [saving, setSaving] = useState<string | null>(null);
  if (pages.length === 1 && pages[0].inUse) return null;

  async function use(page: AccountView, inUse: boolean) {
    setSaving(page.id);
    onProblem(null);
    try {
      await api(`/api/accounts/${page.id}`, { method: "PATCH", json: { inUse } });
      await reload();
    } catch (e) {
      onProblem(problemOf(e));
    }
    setSaving(null);
  }

  return (
    <fieldset className="flex flex-col sm:pl-13">
      <legend className="text-sm font-semibold">{t("pages")}</legend>
      {pages.map((page) => (
        <Choice
          key={page.id}
          label={t("usePage", { name: page.name })}
          checked={page.inUse}
          disabled={saving !== null}
          onChange={(e) => void use(page, e.target.checked)}
        />
      ))}
    </fieldset>
  );
}
