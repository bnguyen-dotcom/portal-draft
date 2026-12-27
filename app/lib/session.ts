import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CognitoJwtVerifier } from "aws-jwt-verify";

export const SESSION_COOKIE = "access_token";

function createVerifier() {
  return CognitoJwtVerifier.create({
    userPoolId: process.env.COGNITO_USER_POOL_ID!,
    clientId: process.env.COGNITO_CLIENT_ID!,
    tokenUse: "access",
  });
}

// Created on first use and then reused, so Cognito's public keys stay cached.
let verifier: ReturnType<typeof createVerifier> | undefined;

/** Returns the signed-in user, or null if there is no valid session. */
export async function getUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  try {
    verifier ??= createVerifier();
    const { sub, username } = await verifier.verify(token);
    return { id: sub, username };
  } catch {
    return null;
  }
}

/** Returns the signed-in user, or sends the visitor to the sign-in page. */
export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/");
  return user;
}
