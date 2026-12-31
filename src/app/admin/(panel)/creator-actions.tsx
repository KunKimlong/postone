"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { call, wordsOf } from "../_components/call";
import { adminInput } from "../_components/parts";

export function CreatorActions({ workspaceId, name }: { workspaceId: string; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<"trial" | "payment" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = (field: string) => String(form.get(field) ?? "");
    setBusy(true);
    setError(null);
    try {
      if (open === "trial") {
        await call(`/api/admin/creators/${workspaceId}/trial`, { until: text("until") });
      } else {
        await call(`/api/admin/creators/${workspaceId}/payment`, {
          amount: Number(text("amount")),
          reference: text("reference"),
          paidUntil: text("until"),
        });
      }
      setOpen(null);
      router.refresh();
    } catch (err) {
      setError(wordsOf(err));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="h-9" onClick={() => setOpen("payment")}>
          Record payment
        </Button>
        <Button variant="ghost" className="h-9" onClick={() => setOpen("trial")}>
          Extend trial
        </Button>
      </div>
    );
  }
  return (
    <form
      onSubmit={(e) => void save(e)}
      aria-label={`${open === "trial" ? "Extend the trial of" : "Record a payment from"} ${name}`}
      className="flex max-w-xs flex-col gap-3"
    >
      {open === "payment" && (
        <>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Amount in US dollars
            <input
              name="amount"
              type="number"
              min="0.01"
              step="0.01"
              placeholder="0.00"
              required
              autoFocus
              className={adminInput}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            KHQR reference from the bank
            <input
              name="reference"
              placeholder="Copy it from the bank app"
              required
              maxLength={100}
              autoComplete="off"
              className={adminInput}
            />
          </label>
        </>
      )}
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {open === "trial" ? "Trial ends after" : "Paid until, this day included"}
        <input name="until" type="date" required className={adminInput} />
      </label>
      {error && (
        <p role="alert" className="text-failed text-sm font-semibold">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" className="h-9" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </Button>
        <Button
          variant="ghost"
          className="h-9"
          disabled={busy}
          onClick={() => {
            setOpen(null);
            setError(null);
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
