import Link from "next/link";
import { Logo } from "@/components/logo";
import { env } from "@/server/env";
import { HumanCheckSettings } from "./_components/human-check";
import { LanguageChoice } from "./_components/language-choice";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-5 py-8 sm:py-14">
      <header className="flex items-center justify-between gap-3">
        <Link href="/" className="text-primary rounded-lg">
          <Logo />
        </Link>
        <LanguageChoice />
      </header>
      <main>
        <HumanCheckSettings siteKey={env().TURNSTILE_SITE_KEY}>{children}</HumanCheckSettings>
      </main>
    </div>
  );
}
