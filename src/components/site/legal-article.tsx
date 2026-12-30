import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { PageTitle } from "@/components/section";
import { LEGAL } from "@/content/legal";
import type { Block, LegalPages } from "@/content/legal-types";
import { LEGAL_UPDATED, operator } from "@/content/operator";
import { toLanguage } from "@/i18n/language";

/** One of the legal pages, in the language of the visitor. */
export async function LegalArticle({ page }: { page: keyof LegalPages }) {
  const { title, sections } = LEGAL[toLanguage(await getLocale())](operator())[page];
  const t = await getTranslations("site");
  const format = await getFormatter();
  const date = format.dateTime(LEGAL_UPDATED, {
    day: "numeric",
    month: "long",
    year: "numeric",
    numberingSystem: "latn",
  });
  return (
    <article className="flex max-w-3xl flex-col gap-8 leading-relaxed">
      <div className="flex flex-col gap-2">
        <PageTitle>{title}</PageTitle>
        <p className="text-muted-foreground text-sm">{t("updated", { date })}</p>
      </div>
      {sections.map((section) => (
        <section key={section.title} className="flex flex-col gap-3">
          <h2 className="text-xl leading-snug font-bold">{section.title}</h2>
          {section.blocks.map((block, i) => (
            <BlockView key={i} block={block} />
          ))}
        </section>
      ))}
    </article>
  );
}

function BlockView({ block }: { block: Block }) {
  if ("p" in block) return <p className="break-words">{block.p}</p>;
  if ("list" in block) {
    return (
      <ul className="flex list-disc flex-col gap-1.5 pl-5">
        {block.list.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    );
  }
  if ("steps" in block) {
    return (
      <ol className="flex list-decimal flex-col gap-1.5 pl-5">
        {block.steps.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ol>
    );
  }
  if ("links" in block) {
    return (
      <ul className="flex flex-wrap gap-x-6">
        {block.links.map((l) => (
          <li key={l.href}>
            <a
              href={l.href}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-11 items-center font-semibold underline underline-offset-4"
            >
              {l.label}
            </a>
          </li>
        ))}
      </ul>
    );
  }
  // On a narrow phone the table scrolls by itself, not the whole page.
  return (
    <div className="overflow-x-auto" tabIndex={0} role="group" aria-label={block.table.head.join(", ")}>
      <table className="bg-card w-full min-w-120 border-collapse text-left text-[15px]">
        <thead>
          <tr>
            {block.table.head.map((x) => (
              <th key={x} scope="col" className="border-border border p-3 font-bold">
                {x}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.table.rows.map((row) => (
            <tr key={row[0]}>
              {row.map((x, i) => (
                <td key={i} className="border-border border p-3 align-top">
                  {x}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
