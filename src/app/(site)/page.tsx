import { getTranslations } from "next-intl/server";
import { Check, Play } from "lucide-react";
import { BigLink } from "@/components/actions";
import { PlatformLogo } from "@/components/platform-logo";
import { PLATFORM_NAMES, PLATFORMS } from "@/platforms";

/** What PostOne is, and the way to log in. No prices and no sign up: PostOne is by invitation. */
export default async function LandingPage() {
  const t = await getTranslations("site");
  const four = [1, 2, 3, 4] as const;
  return (
    <div className="flex flex-col gap-16 sm:gap-24">
      <section className="bg-sidebar grid items-center gap-10 overflow-hidden rounded-2xl px-5 py-10 text-white sm:px-10 sm:py-14 lg:grid-cols-[1.05fr_1fr] lg:gap-8 lg:px-14 lg:py-20">
        <div className="flex flex-col items-start gap-6">
          <h1 className="text-[42px] leading-[1.12] font-extrabold tracking-tight text-balance sm:text-6xl sm:leading-[1.08] [:lang(km)_&]:text-4xl [:lang(km)_&]:leading-normal sm:[:lang(km)_&]:text-5xl sm:[:lang(km)_&]:leading-normal">
            {t("tagline")}
          </h1>
          <p className="text-sidebar-foreground max-w-lg text-lg leading-relaxed">{t("intro")}</p>
          <BigLink href="/login" className="focus-visible:ring-sidebar-ring min-h-13 px-8 text-base">
            {t("logIn")}
          </BigLink>
          <p className="text-sidebar-foreground text-[15px]">{t("inviteOnly")}</p>
        </div>
        <OneToFour one={t("heroOne")} caption={t("heroCaption")} />
      </section>

      <section className="flex flex-col gap-8">
        <h2 className="text-3xl leading-snug font-bold tracking-tight">{t("how")}</h2>
        <ol className="grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {four.map((n) => (
            <li key={n} className="border-foreground flex flex-col gap-2 border-t-2 pt-4">
              <span aria-hidden="true" className="text-primary text-lg font-bold tabular-nums">
                {n}
              </span>
              <h3 className="text-lg leading-snug font-bold">{t(`step${n}Title`)}</h3>
              <p className="text-muted-foreground leading-relaxed">{t(`step${n}`)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1fr_2fr] lg:gap-8">
        <h2 className="text-3xl leading-snug font-bold tracking-tight">{t("promiseTitle")}</h2>
        <div className="flex flex-col gap-6">
          <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {four.map((n) => (
              <li key={n} className="flex gap-3 leading-relaxed">
                <Check className="text-primary mt-1 size-5 shrink-0" strokeWidth={3} aria-hidden="true" />
                {t(`promise${n}`)}
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground text-[15px] leading-relaxed">{t("partner")}</p>
        </div>
      </section>
    </div>
  );
}

/** The idea of the logo: it starts at one dot and opens to every platform. */
function OneToFour({ one, caption }: { one: string; caption: string }) {
  return (
    <div className="mx-auto grid w-full max-w-md grid-cols-[minmax(0,9rem)_1fr_auto] items-stretch sm:grid-cols-[11rem_1fr_auto]">
      <div className="flex flex-col justify-center gap-3">
        <div className="flex aspect-[9/14] flex-col justify-between rounded-xl bg-white p-3 text-[#15132b]">
          <div className="bg-secondary grid flex-1 place-items-center rounded-lg">
            <span className="bg-primary grid size-12 place-items-center rounded-full text-white">
              <Play className="size-6 translate-x-0.5" fill="currentColor" aria-hidden="true" />
            </span>
          </div>
          <p className="pt-3 text-sm leading-snug font-semibold">{caption}</p>
        </div>
        <p className="text-sidebar-foreground text-center text-sm font-semibold">{one}</p>
      </div>
      <svg viewBox="0 0 100 400" preserveAspectRatio="none" className="h-full w-full" aria-hidden="true">
        {[50, 150, 250, 350].map((y) => (
          <path
            key={y}
            d={`M0 200C60 200 40 ${y} 100 ${y}`}
            fill="none"
            className="stroke-chart-2"
            strokeWidth="2.5"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <ul className="grid grid-rows-4">
        {PLATFORMS.map((p) => (
          <li key={p} className="flex items-center gap-3 py-2.5">
            <PlatformLogo platform={p} size="lg" className="border-0" />
            <span className="hidden text-[15px] font-semibold sm:block">{PLATFORM_NAMES[p]}</span>
            <span className="sr-only sm:hidden">{PLATFORM_NAMES[p]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
