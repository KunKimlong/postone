// The text of the legal pages, so that English and Khmer have the same parts (checked by a test).

export type Block =
  | { p: string }
  | { list: string[] }
  | { steps: string[] }
  | { table: { head: string[]; rows: string[][] } }
  | { links: { label: string; href: string }[] };

export type Section = { title: string; blocks: Block[] };
export type LegalPage = { title: string; sections: Section[] };
export type LegalPages = { privacy: LegalPage; terms: LegalPage; deletion: LegalPage };
