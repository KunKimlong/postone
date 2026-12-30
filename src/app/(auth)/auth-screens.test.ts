import { createElement, type ReactElement } from "react";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import en from "@/messages/auth.en.json";
import km from "@/messages/auth.km.json";
import { ProblemText } from "./_components/form";
import { ForgotForm } from "./forgot-password/forgot-form";
import { JoinForm } from "./join/join-form";
import { LoginForm } from "./login/login-form";
import { ResetForm } from "./reset-password/reset-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const MESSAGES = { en, km };
const keysOf = (o: object, before = ""): string[] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keysOf(v as object, `${before}${k}.`) : [before + k]));

function render(locale: "en" | "km", screen: ReactElement) {
  const onError = (e: Error) => {
    throw e; // a missing word
  };
  const props = { locale, messages: MESSAGES[locale], onError, timeZone: "Asia/Phnom_Penh", children: screen };
  return renderToStaticMarkup(createElement(NextIntlClientProvider, props));
}

describe("log in screens", () => {
  it("have the same words in both languages", () => {
    expect(keysOf(km)).toEqual(keysOf(en));
  });

  it.each(["en", "km"] as const)("show without a missing word: %s", (locale) => {
    const t = MESSAGES[locale].auth;
    expect(render(locale, createElement(LoginForm, { next: "/app" }))).toContain(t.login.title);
    const join = render(locale, createElement(JoinForm, { code: "c", email: "a@example.com", passwordMin: 10 }));
    expect(join).toContain("a@example.com");
    expect(join).toContain('href="/privacy"');
    expect(render(locale, createElement(ForgotForm))).toContain('type="email"');
    expect(render(locale, createElement(ResetForm, { token: "t", passwordMin: 10 }))).toContain('type="password"');
    expect(render(locale, createElement(ResetForm, { token: "", passwordMin: 10 }))).toContain("/forgot-password");
    for (const key of Object.keys(t.problems)) {
      expect(render(locale, createElement(ProblemText, { problem: { key, values: { min: 10, max: 128 } } }))).toContain(
        'role="alert"',
      );
    }
  });
});
