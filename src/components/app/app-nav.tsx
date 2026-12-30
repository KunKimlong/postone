"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { House, Link2, Plus, Search, Send, Settings } from "lucide-react";
import { cn } from "cn";
import { Logo } from "@/components/logo";
import { askBeforeLeaving } from "@/lib/leave-guard";

const HOME = { href: "/app", key: "home", icon: House } as const;
const POSTS = { href: "/app/posts", key: "posts", icon: Send } as const;
const NEW_POST = { href: "/app/posts/new", key: "newPost", icon: Plus } as const;
const ACCOUNTS = { href: "/app/accounts", key: "accounts", icon: Link2 } as const;
const SETTINGS = { href: "/app/settings", key: "settings", icon: Settings } as const;

const ring = "focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-offset-2";

/** On the left on a computer. `access` says until when the creator can use PostOne. */
export function SideMenu({ access }: { access: string | null }) {
  const t = useTranslations("nav");
  const path = usePathname();
  return (
    <div className="bg-card sticky top-0 hidden h-dvh w-60 shrink-0 flex-col overflow-y-auto px-5 pb-5 md:flex lg:w-68">
      <div className="flex h-24 shrink-0 items-center px-2">
        <Link href="/app" onNavigate={askBeforeLeaving("/app")} className={cn(ring, "text-primary rounded-lg")}>
          <Logo />
        </Link>
      </div>
      <nav aria-label={t("main")} className="mt-2">
        <ul className="flex flex-col gap-3">
          {[HOME, POSTS, ACCOUNTS, SETTINGS].map(({ href, key, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                onNavigate={askBeforeLeaving(href)}
                aria-current={path === href ? "page" : undefined}
                className={cn(
                  ring,
                  "flex min-h-13 items-center gap-4 rounded-full px-6 text-[15px] font-semibold",
                  path === href ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                )}
              >
                <Icon
                  className={cn("size-5 shrink-0", path !== href && "text-input")}
                  strokeWidth={2.25}
                  aria-hidden="true"
                />
                {t(key)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-auto pt-10">
        <div className="bg-secondary flex flex-col items-center gap-3 rounded-3xl px-4 pb-4 text-center">
          <PostsPicture />
          {access && <p className="text-secondary-foreground text-[13px] leading-relaxed font-semibold">{access}</p>}
        </div>
      </div>
    </div>
  );
}

/** A video, a photo and a text that go out together. It stands a little above its box. */
function PostsPicture() {
  return (
    <svg viewBox="0 0 160 112" className="-mt-8 w-40" aria-hidden="true">
      <g transform="rotate(-14 42 62)">
        <rect className="fill-chart-4" x="14" y="26" width="56" height="70" rx="10" />
        <rect className="fill-card" x="22" y="34" width="40" height="34" rx="6" />
        <path className="fill-primary" d="M37 43v16l13-8z" />
        <rect className="fill-card" x="22" y="76" width="28" height="5" rx="2.5" />
      </g>
      <g transform="rotate(14 118 62)">
        <rect className="fill-chart-2" x="90" y="26" width="56" height="70" rx="10" />
        <path
          className="stroke-card"
          d="M100 42h36M100 54h36M100 66h36M100 78h20"
          strokeWidth="5"
          strokeLinecap="round"
          fill="none"
        />
      </g>
      <rect className="fill-primary" x="48" y="12" width="64" height="82" rx="12" />
      <rect className="fill-card" x="57" y="21" width="46" height="42" rx="7" />
      <circle className="fill-chart-2" cx="70" cy="34" r="5" />
      <path className="fill-chart-4" d="M61 59l15-15 9 9 5-5 11 11z" />
      <rect className="fill-card" x="57" y="71" width="46" height="5" rx="2.5" />
      <rect className="fill-chart-2" x="57" y="81" width="28" height="5" rx="2.5" />
    </svg>
  );
}

/** Search, "New post" and the creator. On a phone only where it helps: the menu there has "New post". */
export function TopBar({ name }: { name: string }) {
  const t = useTranslations("nav");
  const path = usePathname();
  const router = useRouter();
  const words = useSearchParams().get("q") ?? "";

  function search(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q")).trim();
    const goTo = q ? `/app/posts?q=${encodeURIComponent(q)}` : "/app/posts";
    let stay = false;
    askBeforeLeaving(goTo)({ preventDefault: () => (stay = true) });
    if (!stay) router.push(goTo);
  }

  return (
    <header
      className={cn(
        "bg-card z-10 items-center gap-3 px-4 py-3 sm:px-6 md:sticky md:top-0 md:flex md:h-24 md:gap-6 md:px-0 md:py-0",
        path === HOME.href || path === POSTS.href ? "flex" : "hidden",
      )}
    >
      <form role="search" onSubmit={search} className="relative min-w-0 flex-1 md:max-w-lg">
        <input
          key={words}
          type="search"
          name="q"
          defaultValue={words}
          maxLength={100}
          aria-label={t("search")}
          placeholder={t("search")}
          className={cn(
            ring,
            "bg-muted placeholder:text-muted-foreground h-12 w-full rounded-full pr-5 pl-13 text-base",
          )}
        />
        <button
          type="submit"
          aria-label={t("searchGo")}
          className={cn(ring, "absolute inset-y-0 left-1 grid w-11 place-items-center rounded-full")}
        >
          <Search className="size-5" aria-hidden="true" />
        </button>
      </form>
      <Link
        href={NEW_POST.href}
        onNavigate={askBeforeLeaving(NEW_POST.href)}
        aria-current={path === NEW_POST.href ? "page" : undefined}
        className={cn(
          ring,
          "ml-auto hidden min-h-12 shrink-0 items-center gap-2 rounded-full px-6 text-[15px] font-bold md:flex",
          path === NEW_POST.href
            ? "bg-secondary text-secondary-foreground"
            : "bg-primary text-primary-foreground hover:bg-primary-hover",
        )}
      >
        <Plus className="size-[18px]" strokeWidth={2.75} aria-hidden="true" />
        {t("newPost")}
      </Link>
      <Link
        href={SETTINGS.href}
        onNavigate={askBeforeLeaving(SETTINGS.href)}
        className={cn(ring, "flex min-h-11 shrink-0 items-center gap-3 rounded-full")}
      >
        <span
          aria-hidden="true"
          className="bg-secondary text-secondary-foreground grid size-11 shrink-0 place-items-center rounded-full font-bold uppercase"
        >
          {[...name.trim()][0]}
        </span>
        <span className="sr-only max-w-40 truncate text-[15px] font-semibold lg:not-sr-only">{name}</span>
      </Link>
    </header>
  );
}

/** At the bottom on a phone. "New post" is in the middle, where the thumb is. */
export function PhoneMenu() {
  const t = useTranslations("nav");
  const path = usePathname();
  return (
    <nav
      aria-label={t("main")}
      className="bg-card border-border fixed inset-x-0 bottom-0 z-20 border-t pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {[HOME, POSTS, NEW_POST, ACCOUNTS, SETTINGS].map(({ href, key, icon: Icon }) => {
          const here = path === href;
          const main = key === "newPost";
          return (
            <li key={href}>
              <Link
                href={href}
                onNavigate={askBeforeLeaving(href)}
                aria-current={here ? "page" : undefined}
                className={cn(
                  "focus-visible:ring-ring flex min-h-16 flex-col items-center justify-center gap-1 px-0.5 text-center text-[11px] leading-tight font-semibold outline-none focus-visible:ring-2 focus-visible:ring-inset",
                  here ? "text-foreground" : "text-muted-foreground",
                )}
              >
                <span
                  className={cn(
                    "grid h-7 w-12 place-items-center rounded-full",
                    here && "bg-secondary text-secondary-foreground",
                    main && !here && "bg-primary text-primary-foreground",
                  )}
                >
                  <Icon className="size-5 shrink-0" strokeWidth={main ? 3 : 2} aria-hidden="true" />
                </span>
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
