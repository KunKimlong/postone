import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LanguageSwitch } from "@/components/language-switch";
import { Logo } from "@/components/logo";

const PAGES = [
  ["/privacy", "privacy"],
  ["/terms", "terms"],
  ["/data-deletion", "dataDeletion"],
] as const;

export default async function SiteLayout({ children }: LayoutProps<"/">) {
  const t = await getTranslations("site");
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3 py-4 sm:py-5">
        <Link href="/" className="text-primary rounded-lg">
          <Logo />
        </Link>
        <LanguageSwitch />
      </header>
      <main className="flex-1 pb-6">{children}</main>
      <footer className="border-border mt-12 border-t py-5">
        <nav aria-label={t("footer")}>
          <ul className="text-muted-foreground flex flex-wrap gap-x-6 text-[15px]">
            {PAGES.map(([href, key]) => (
              <li key={href}>
                <Link
                  href={href}
                  className="hover:text-foreground flex min-h-11 items-center underline underline-offset-4"
                >
                  {t(key)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </footer>
    </div>
  );
}
