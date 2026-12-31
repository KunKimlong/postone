"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { call, wordsOf } from "../_components/call";
import { adminInput } from "../_components/parts";

type Setup = { totpURI: string; backupCodes: string[] };

export function TwoFactorSetup() {
  const router = useRouter();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      if (!setup) {
        setSetup(await call<Setup>("/api/auth/two-factor/enable", { password: String(form.get("password")) }));
        setBusy(false);
        return;
      }
      await call("/api/auth/two-factor/verify-totp", { code: String(form.get("code")).replace(/\s/g, "") });
      router.replace("/admin");
    } catch (err) {
      setError(wordsOf(err));
      setBusy(false);
    }
  }

  const secret = setup ? (new URL(setup.totpURI).searchParams.get("secret") ?? "") : "";
  return (
    <Card className="gap-5 px-6 py-6 text-[15px]">
      {setup && (
        <ol className="flex list-decimal flex-col gap-4 pl-5">
          <li>
            In the authenticator app, choose “Enter a setup key”. The name is PostOne, and the key is:
            <code className="bg-muted mt-2 block rounded-lg p-3 text-base font-bold break-all select-all">
              {secret.replace(/(.{4})(?=.)/g, "$1 ")}
            </code>
            <a href={setup.totpURI} className="mt-2 inline-block font-semibold underline underline-offset-4">
              On this phone: open the app with the key
            </a>
          </li>
          <li>
            Keep these backup codes in your password manager. Each one works once, if you lose your phone. They are not
            shown again.
            <ul className="bg-muted mt-2 grid grid-cols-2 gap-2 rounded-lg p-3 font-mono text-sm select-all">
              {setup.backupCodes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </li>
          <li>Enter the 6-digit code that the app shows now.</li>
        </ol>
      )}
      <form key={setup ? "code" : "password"} onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        {setup ? (
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Code from the app
            <input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              required
              className={adminInput}
            />
          </label>
        ) : (
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Your password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              required
              autoFocus
              className={adminInput}
            />
          </label>
        )}
        {error && (
          <p role="alert" className="text-failed text-sm font-semibold">
            {error}
          </p>
        )}
        <Button type="submit" className="h-11" disabled={busy}>
          {busy ? "One moment…" : setup ? "Turn it on" : "Continue"}
        </Button>
      </form>
    </Card>
  );
}
