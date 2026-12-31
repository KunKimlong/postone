"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { call, wordsOf } from "../../_components/call";
import { adminInput } from "../../_components/parts";

type Made = { link: string; emailed: boolean };

export function InviteForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<(Made & { email: string }) | null>(null);
  const [copied, setCopied] = useState(false);

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const target = e.currentTarget;
    const form = new FormData(target);
    const email = String(form.get("email") ?? "").trim();
    setBusy(true);
    setError(null);
    setMade(null);
    setCopied(false);
    try {
      const answer = await call<Made>("/api/admin/invitations", {
        email,
        trialDays: Number(form.get("trialDays")),
        language: form.get("language"),
      });
      setMade({ ...answer, email });
      target.reset();
      router.refresh();
    } catch (err) {
      setError(wordsOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!made) return;
    try {
      await navigator.clipboard.writeText(made.link);
      setCopied(true);
    } catch {
      setError("The browser didn't copy it. Select the link and copy it yourself.");
    }
  }

  return (
    <Card className="gap-5 px-6 py-5">
      <form onSubmit={(e) => void create(e)} className="flex flex-wrap items-end gap-4">
        <label className="flex min-w-60 flex-1 flex-col gap-1.5 text-sm font-semibold">
          Email
          <input
            name="email"
            type="email"
            placeholder="name@example.com"
            required
            autoComplete="off"
            className={adminInput}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Trial days
          <input
            name="trialDays"
            type="number"
            min={1}
            max={365}
            defaultValue={14}
            required
            className={`${adminInput} w-28`}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Email in
          <select name="language" defaultValue="km" className={adminInput}>
            <option value="km">Khmer</option>
            <option value="en">English</option>
          </select>
        </label>
        <Button type="submit" className="h-10 px-5" disabled={busy}>
          {busy ? "Creating…" : "Create invitation"}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-failed text-sm font-semibold">
          {error}
        </p>
      )}
      {made && (
        <div role="status" className="bg-secondary flex flex-col gap-3 rounded-xl p-4 text-[15px]">
          <p>
            Invitation for <b>{made.email}</b>.{" "}
            {made.emailed ? "The email is on its way." : "The email could not be sent. Send the link yourself."} This
            link is shown only now, and works once.
          </p>
          <code className="bg-card rounded-lg p-3 text-sm break-all select-all">{made.link}</code>
          <Button variant="outline" className="h-10 w-fit" onClick={() => void copy()}>
            {copied ? "Copied" : "Copy the link"}
          </Button>
        </div>
      )}
    </Card>
  );
}

export function CancelInvitation({ id }: { id: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  return (
    <Button
      variant="ghost"
      className="h-9"
      disabled={state === "busy"}
      onClick={() => {
        setState("busy");
        call(`/api/admin/invitations/${id}`, {}, "DELETE").then(
          () => {
            setState("idle");
            router.refresh();
          },
          () => setState("failed"),
        );
      }}
    >
      {state === "failed" ? "Didn't work. Try again" : "Cancel"}
    </Button>
  );
}
