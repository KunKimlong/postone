"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { BigButton } from "@/components/actions";
import { Field } from "@/components/form";
import { ProblemAlert } from "@/components/problems";
import { api, problemOf } from "@/lib/api";
import type { Problem } from "@/platforms";

/** Telegram has no log in page. The creator makes a bot, and gives us its token and the channel. */
export function TelegramConnect({ onConnected, onCancel }: { onConnected: () => void; onCancel: () => void }) {
  const t = useTranslations("accounts");
  const tCommon = useTranslations("common");
  const [token, setToken] = useState("");
  const [chat, setChat] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await api("/api/accounts/connect/telegram", { method: "POST", json: { token, chat } });
      onConnected();
    } catch (e) {
      setProblem(problemOf(e));
      setBusy(false);
    }
  }

  const input = { autoComplete: "off", autoCapitalize: "none", spellCheck: false, maxLength: 200, required: true };
  return (
    <form onSubmit={connect} className="flex flex-col gap-6 sm:pl-13">
      <Step number={1} text={t("telegramStep1")}>
        <Field
          label={t("telegramToken")}
          placeholder="123456789:AAExample…"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          autoFocus
          {...input}
        />
      </Step>
      <Step number={2} text={t("telegramStep2")}>
        <Field
          label={t("telegramChat")}
          placeholder="@mychannel"
          hint={t("telegramChatHint")}
          value={chat}
          onChange={(e) => setChat(e.target.value)}
          {...input}
        />
      </Step>
      <ProblemAlert problem={problem} />
      <div className="flex flex-wrap gap-2">
        <BigButton type="submit" disabled={busy}>
          {t(busy ? "telegramChecking" : "telegramCheck")}
        </BigButton>
        <BigButton variant="outline" onClick={onCancel} disabled={busy}>
          {tCommon("cancel")}
        </BigButton>
      </div>
      <p className="text-muted-foreground text-sm leading-relaxed">{t("telegramSafe")}</p>
    </form>
  );
}

function Step({ number, text, children }: { number: number; text: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="flex gap-3 text-[15px] leading-relaxed">
        <span className="bg-foreground text-card mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-sm font-bold">
          {number}
        </span>
        {text}
      </p>
      {children}
    </div>
  );
}
