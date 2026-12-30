"use client";

import { createContext, useContext, useEffect, useImperativeHandle, useRef } from "react";
import { useLocale } from "next-intl";

// Cloudflare Turnstile on the log in screens. Most people never see it: the box shows only when Cloudflare wants
// a tap. Cloudflare has no Khmer, so there it uses the language of the browser.

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const WAIT_MS = 30_000;

type Turnstile = {
  render: (box: HTMLElement, options: Record<string, unknown>) => string | undefined;
  reset: (widget: string) => void;
  remove: (widget: string) => void;
};

const SiteKey = createContext<string | undefined>(undefined);

/** Without a key the check is off. */
export function HumanCheckSettings({ siteKey, children }: { siteKey?: string; children: React.ReactNode }) {
  return <SiteKey value={siteKey}>{children}</SiteKey>;
}

let loading: Promise<Turnstile> | undefined;
function load(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    const failed = () => {
      loading = undefined; // the next screen tries again
      script.remove();
      reject(new Error("Turnstile didn't load"));
    };
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => {
      const { turnstile } = window as unknown as { turnstile?: Turnstile };
      if (turnstile) resolve(turnstile);
      else failed();
    };
    script.onerror = failed;
    document.head.append(script);
  });
  return loading;
}

export type HumanCheckHandle = {
  /** A token for one request. Waits until there is one. "": the check is off. null: it didn't work. */
  take: () => Promise<string | null>;
};

export function HumanCheck({ ref }: { ref: React.Ref<HumanCheckHandle> }) {
  const siteKey = useContext(SiteKey);
  const language = useLocale() === "en" ? "en" : "auto";
  const box = useRef<HTMLDivElement>(null);
  const token = useRef<string | null>(null);
  const waiting = useRef<((token: string | null) => void) | null>(null);
  const failed = useRef(false);
  const again = useRef<(() => void) | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!siteKey || !element) return;
    let closed = false;
    let close = () => {};
    const answer = (value: string | null) => {
      failed.current = value === null;
      token.current = value;
      if (!waiting.current) return;
      waiting.current(value);
      waiting.current = null;
    };
    load().then(
      (turnstile) => {
        if (closed) return;
        const widget = turnstile.render(element, {
          sitekey: siteKey,
          language,
          theme: "light",
          size: "flexible",
          appearance: "interaction-only",
          callback: answer,
          "expired-callback": () => (token.current = null), // Turnstile makes a new one by itself
          "error-callback": () => {
            answer(null);
            return true; // we show our own words
          },
        });
        if (!widget) return answer(null);
        again.current = () => turnstile.reset(widget);
        close = () => turnstile.remove(widget);
      },
      () => answer(null),
    );
    return () => {
      closed = true;
      close();
    };
  }, [siteKey, language]);

  useImperativeHandle(
    ref,
    () => ({
      async take() {
        if (!siteKey) return "";
        if (failed.current) {
          if (again.current) {
            failed.current = false;
            again.current(); // ready for the next try
          }
          return null;
        }
        const value =
          token.current ??
          (await new Promise<string | null>((resolve) => {
            const timer = setTimeout(() => {
              waiting.current = null;
              resolve(null);
            }, WAIT_MS);
            waiting.current = (v) => {
              clearTimeout(timer);
              resolve(v);
            };
          }));
        if (value === null) return null;
        token.current = null; // a token works once
        again.current?.();
        return value;
      },
    }),
    [siteKey],
  );

  return siteKey ? <div ref={box} className="empty:hidden" /> : null;
}
