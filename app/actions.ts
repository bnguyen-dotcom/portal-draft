"use server";

import { createHmac } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { SESSION_COOKIE } from "./lib/session";

export type LoginState = { error: string; username: string };

const cognito = new CognitoIdentityProviderClient({
  region: process.env.COGNITO_REGION,
});

export async function login(
  _previousState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const fail = (error: string): LoginState => ({ error, username });

  if (!username || !password) {
    return fail("Enter your username and password.");
  }

  const clientId = process.env.COGNITO_CLIENT_ID;
  const clientSecret = process.env.COGNITO_CLIENT_SECRET;
  if (!clientId) {
    console.error("COGNITO_CLIENT_ID is not set in .env.local");
    return fail("Sign-in isn't set up yet.");
  }

  const authParameters: Record<string, string> = {
    USERNAME: username,
    PASSWORD: password,
  };
  // Cognito requires this only when the app client has a secret.
  if (clientSecret) {
    authParameters.SECRET_HASH = createHmac("sha256", clientSecret)
      .update(username + clientId)
      .digest("base64");
  }

  try {
    const { AuthenticationResult, ChallengeName } = await cognito.send(
      new InitiateAuthCommand({
        AuthFlow: "USER_PASSWORD_AUTH",
        ClientId: clientId,
        AuthParameters: authParameters,
      }),
    );

    if (!AuthenticationResult?.AccessToken) {
      // Cognito wants another step first, such as a new password or MFA code.
      console.error("Unsupported Cognito challenge:", ChallengeName);
      return fail("Your account needs an extra step before you can sign in.");
    }

    (await cookies()).set(SESSION_COOKIE, AuthenticationResult.AccessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: AuthenticationResult.ExpiresIn,
    });
  } catch (error) {
    const { name, message } = error as Error;
    // Cognito also uses NotAuthorizedException for a bad client secret.
    console.error(`Cognito sign-in failed: ${name}: ${message}`);
    if (name === "NotAuthorizedException" || name === "UserNotFoundException") {
      return fail("Incorrect username or password.");
    }
    return fail("Something went wrong. Please try again.");
  }

  // redirect() works by throwing, so it must stay outside the try/catch.
  redirect("/dashboard");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/");
}
