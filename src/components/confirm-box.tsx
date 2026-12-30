"use client";

import { useEffect, useRef } from "react";
import { BigButton } from "@/components/actions";

/** A question inside the page. The focus moves to it, so a keyboard or screen reader user finds it. */
export function ConfirmBox({
  title,
  text,
  yes,
  no,
  busy = false,
  onYes,
  onNo,
}: {
  title?: string;
  text: string;
  yes: string;
  no: string;
  busy?: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  return (
    <div
      ref={box}
      role="group"
      aria-label={title ?? text}
      tabIndex={-1}
      onKeyDown={(e) => e.key === "Escape" && onNo()}
      className="bg-action-bg flex flex-col gap-3 rounded-lg p-4 outline-none"
    >
      {title && <p className="font-bold">{title}</p>}
      <p className="text-[15px] leading-relaxed">{text}</p>
      <div className="flex flex-wrap gap-2">
        <BigButton onClick={onYes} disabled={busy}>
          {yes}
        </BigButton>
        <BigButton variant="outline" onClick={onNo} disabled={busy}>
          {no}
        </BigButton>
      </div>
    </div>
  );
}
