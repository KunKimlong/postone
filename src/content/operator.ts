import "server-only";

// Who runs PostOne: the facts for the Privacy Policy, Terms and data deletion page. Set them on the server
// (OPERATOR_... in .env). A missing fact shows as "[...]" on the page, so nobody can overlook it.

const fact = (name: string, missing: string) => process.env[name]?.trim() || `[${missing}]`;

export function operator() {
  return {
    name: fact("OPERATOR_NAME", "operator name"),
    address: fact("OPERATOR_ADDRESS", "address"),
    email: fact("OPERATOR_EMAIL", "contact email"),
    hosting: fact("OPERATOR_HOSTING", "hosting company"),
    hostingRegion: fact("OPERATOR_HOSTING_REGION", "hosting region"),
    filesRegion: fact("OPERATOR_FILES_REGION", "file storage region"),
  };
}

export type Operator = ReturnType<typeof operator>;

/** Change this when the text of one of the three pages changes. */
export const LEGAL_UPDATED = new Date("2026-12-29T00:00:00+07:00");
