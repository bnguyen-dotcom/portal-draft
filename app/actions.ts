"use server";

import { createHmac } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  type AuthenticationResultType,
  CognitoIdentityProviderClient,
  ConfirmForgotPasswordCommand,
  ForgotPasswordCommand,
  InitiateAuthCommand,
  RespondToAuthChallengeCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { logAccess } from "./lib/access";
import { loadUser, SESSION_COOKIE } from "./lib/session";

export type LoginState = {
  error: string;
  username: string;
  /** Set when someone with a temporary password must choose their own. */
  firstSignIn?: { username: string; session: string; missing: string[] };
};

const cognito = new CognitoIdentityProviderClient({
  region: process.env.COGNITO_REGION,
});

/** Cognito requires this only when the app client has a secret. */
function secretHash(username: string) {
  const secret = process.env.COGNITO_CLIENT_SECRET;
  if (!secret) return undefined;
  return createHmac("sha256", secret)
    .update(username + process.env.COGNITO_CLIENT_ID)
    .digest("base64");
}

const PASSWORD_RULES =
  "Use at least 8 characters, with an uppercase letter, a lowercase letter, a number and a symbol.";

/** Saves the session cookie. Returns a message if they can't sign in. */
async function startSession(result: AuthenticationResultType | undefined) {
  const token = result?.AccessToken;
  if (!token) return "Your account needs an extra step before you can sign in.";
  const user = await loadUser(token);
  if (!user) return "Your access has been turned off. Ask your portal admin.";

  await logAccess(user, "Signed in");
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: result.ExpiresIn,
  });
  return null;
}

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
  if (!process.env.COGNITO_CLIENT_ID) {
    console.error("COGNITO_CLIENT_ID is not set in .env.local");
    return fail("Sign-in isn't set up yet.");
  }

  const hash = secretHash(username);
  try {
    const {
      AuthenticationResult,
      ChallengeName,
      ChallengeParameters,
      Session,
    } = await cognito.send(
      new InitiateAuthCommand({
        AuthFlow: "USER_PASSWORD_AUTH",
        ClientId: process.env.COGNITO_CLIENT_ID,
        AuthParameters: {
          USERNAME: username,
          PASSWORD: password,
          ...(hash && { SECRET_HASH: hash }),
        },
      }),
    );

    if (ChallengeName === "NEW_PASSWORD_REQUIRED" && Session) {
      const missing: string[] = JSON.parse(
        ChallengeParameters?.requiredAttributes ?? "[]",
      );
      return {
        error: "",
        username,
        firstSignIn: {
          username: ChallengeParameters?.USER_ID_FOR_SRP ?? username,
          session: Session,
          missing: missing.map((name) => name.replace("userAttributes.", "")),
        },
      };
    }
    if (ChallengeName) {
      console.error("Unsupported Cognito challenge:", ChallengeName);
    }
    const problem = await startSession(AuthenticationResult);
    if (problem) return fail(problem);
  } catch (error) {
    const { name, message } = error as Error;
    // Cognito also uses NotAuthorizedException for a bad client secret.
    console.error(`Cognito sign-in failed: ${name}: ${message}`);
    if (name === "NotAuthorizedException" || name === "UserNotFoundException") {
      return fail("Incorrect username or password.");
    }
    if (name === "PasswordResetRequiredException") {
      return fail("Choose “Forgot password?” to set a new password.");
    }
    return fail("Something went wrong. Please try again.");
  }

  // redirect() works by throwing, so it must stay outside the try/catch.
  redirect("/dashboard");
}

/** Replaces a temporary password, then signs the person in. */
export async function setFirstPassword(
  { username, session, missing }: NonNullable<LoginState["firstSignIn"]>,
  _previousError: string,
  formData: FormData,
): Promise<string> {
  const password = String(formData.get("password") ?? "");
  if (password !== formData.get("confirm")) return "The passwords don't match.";

  const hash = secretHash(username);
  try {
    const { AuthenticationResult } = await cognito.send(
      new RespondToAuthChallengeCommand({
        ChallengeName: "NEW_PASSWORD_REQUIRED",
        ClientId: process.env.COGNITO_CLIENT_ID,
        Session: session,
        ChallengeResponses: {
          USERNAME: username,
          NEW_PASSWORD: password,
          ...(hash && { SECRET_HASH: hash }),
          ...Object.fromEntries(
            missing.map((name) => [
              `userAttributes.${name}`,
              String(formData.get(`attribute:${name}`) ?? "").trim(),
            ]),
          ),
        },
      }),
    );
    const problem = await startSession(AuthenticationResult);
    if (problem) return problem;
  } catch (error) {
    const { name } = error as Error;
    console.error("Setting a first password failed:", name);
    if (name === "InvalidPasswordException") return PASSWORD_RULES;
    if (name === "InvalidParameterException") {
      return "Check each answer. A phone number needs its country code, like +15555550123.";
    }
    if (name === "NotAuthorizedException") {
      return "That took too long. Reload the page and sign in again with your temporary password.";
    }
    return "Something went wrong. Please try again.";
  }
  redirect("/dashboard");
}

export type ResetState = {
  step: "request" | "confirm" | "done";
  username: string;
  error: string;
};

/** Emails a code, then uses that code to set a new password. */
export async function resetPassword(
  previous: ResetState,
  formData: FormData,
): Promise<ResetState> {
  const ClientId = process.env.COGNITO_CLIENT_ID;
  if (previous.step !== "confirm") {
    const username = String(formData.get("username") ?? "").trim();
    if (!username) return { ...previous, error: "Enter your username." };
    try {
      await cognito.send(
        new ForgotPasswordCommand({
          ClientId,
          Username: username,
          SecretHash: secretHash(username),
        }),
      );
    } catch (error) {
      const { name } = error as Error;
      console.error("Requesting a password reset failed:", name);
      if (
        name === "LimitExceededException" ||
        name === "TooManyRequestsException"
      ) {
        return {
          ...previous,
          username,
          error: "Too many tries. Please wait a while and try again.",
        };
      }
      // Anything else looks the same as success, so this page can't be used to
      // find out which usernames exist.
    }
    return { step: "confirm", username, error: "" };
  }

  const { username } = previous;
  const password = String(formData.get("password") ?? "");
  const fail = (error: string): ResetState => ({ ...previous, error });
  if (password !== formData.get("confirm")) {
    return fail("The passwords don't match.");
  }
  try {
    await cognito.send(
      new ConfirmForgotPasswordCommand({
        ClientId,
        Username: username,
        SecretHash: secretHash(username),
        ConfirmationCode: String(formData.get("code") ?? "").trim(),
        Password: password,
      }),
    );
  } catch (error) {
    const { name } = error as Error;
    console.error("Resetting a password failed:", name);
    if (name === "InvalidPasswordException") return fail(PASSWORD_RULES);
    if (
      name === "LimitExceededException" ||
      name === "TooManyFailedAttemptsException"
    ) {
      return fail("Too many tries. Please wait a while and try again.");
    }
    return fail("That code is wrong or has expired.");
  }
  return { step: "done", username, error: "" };
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/");
}
