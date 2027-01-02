import { beforeAll, vi } from "vitest";
import { database } from "./database";
import { signedIn } from "./helpers";

// A fixed day, so that the tests give the same answer next year.
vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-01T20:00:00Z") });

vi.mock("../app/lib/db", async () => {
  const { database } = await import("./database");
  const query = async (text: string, params?: unknown[]) => {
    // Time moves on a little, so that no two changes are at the same time.
    vi.advanceTimersByTime(1);
    return (await database).query(text, params);
  };
  return { query, connect: async () => ({ query, release() {} }) };
});

vi.mock("next/cache", () => ({ revalidatePath() {}, io: async () => {} }));

vi.mock("next/navigation", () => ({
  redirect(path: string) {
    throw new Error(`Went to ${path}`);
  },
  notFound() {
    throw new Error("Not found");
  },
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (signedIn.as ? { value: signedIn.as } : undefined),
  }),
}));

// The cookie is the username here, instead of a token from Cognito.
vi.mock("aws-jwt-verify", () => ({
  CognitoJwtVerifier: {
    create: () => ({
      verify: async (token: string) => ({
        sub: token,
        username: token,
        jti: token,
        auth_time: Date.now() / 1000,
      }),
    }),
  },
}));

beforeAll(async () => {
  await database;
});
