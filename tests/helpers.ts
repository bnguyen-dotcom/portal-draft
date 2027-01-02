import { database } from "./database";

/** Who the portal thinks is using it. Null is someone who hasn't signed in. */
export const signedIn: { as: string | null } = { as: null };

export const everyone = [
  "mainAdmin",
  "admin",
  "district",
  "northOffice",
  "southOffice",
  "tess",
  "ana",
  "gus",
  "hal",
  "closed",
  "newcomer",
];

/**
 * Does something as one person. Pages that send them elsewhere, or refuse,
 * give a message such as "Went to /".
 */
export async function as<Result>(
  person: string | null,
  action: () => Promise<Result>,
): Promise<Result | string> {
  signedIn.as = person;
  try {
    return await action();
  } catch (error) {
    return (error as Error).message;
  } finally {
    signedIn.as = null;
  }
}

export async function sql<Row>(text: string, params?: unknown[]) {
  return (await (await database).query<Row>(text, params)).rows;
}

export function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.append(name, value);
  return data;
}

export const emptyForm = { error: "", values: {}, attempt: 0 };

/** The error a form shows, or where it went after saving. */
export const outcome = (result: { error: string } | string | null) =>
  typeof result === "string" ? result : (result?.error ?? "Saved");
