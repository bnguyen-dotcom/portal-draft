"use server";

import { createHmac } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import {
  AssociateSoftwareTokenCommand,
  type AuthenticationResultType,
  CognitoIdentityProviderClient,
  ConfirmForgotPasswordCommand,
  ForgotPasswordCommand,
  InitiateAuthCommand,
  RespondToAuthChallengeCommand,
  SetUserMFAPreferenceCommand,
  VerifySoftwareTokenCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { logAccess } from "./lib/access";
import {
  forgetTwoStep,
  loadUser,
  recordTwoStep,
  SESSION_COOKIE,
} from "./lib/session";

/** Holds the session until an authenticator app is set up. */
const SETUP_COOKIE = "two_step_setup";

/** What an authenticator app needs, as a picture, a link and text. */
export type TwoStepSetup = { qr: string; uri: string; secret: string };

export type LoginState = {
  error: string;
  username: string;
  /** Set when someone with a temporary password must choose their own. */
  firstSignIn?: { username: string; session: string; missing: string[] };
  /** Set when they must enter a code from their authenticator app. */
  challenge?: { username: string; session: string };
  /** Set when they must link an authenticator app first. */
  setup?: TwoStepSetup;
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

async function setCookie(name: string, token: string, maxAge?: number) {
  (await cookies()).set(name, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

const ACCESS_OFF = "Your access has been turned off. Ask your portal admin.";

/**
 * Saves the session cookie, or starts setting up an authenticator app if the
 * person needs one. Returns null once they're signed in.
 */
async function startSession(
  result: AuthenticationResultType | undefined,
  enteredCode = false,
): Promise<{ error: string; setup?: TwoStepSetup } | null> {
  const token = result?.AccessToken;
  if (!token) {
    return {
      error: "Your account needs an extra step before you can sign in.",
    };
  }
  if (enteredCode) await recordTwoStep(token);
  let user = await loadUser(token);
  if (user && !enteredCode) {
    // Cognito always asks for a code once an app is set up. It didn't, so
    // whatever was recorded before is out of date.
    await forgetTwoStep(user.id);
    user = await loadUser(token);
  }
  if (!user) return { error: ACCESS_OFF };

  if (user.lacksTwoStep) {
    const { SecretCode: secret } = await cognito.send(
      new AssociateSoftwareTokenCommand({ AccessToken: token }),
    );
    if (!secret) throw new Error("Cognito didn't return a key");
    const label = encodeURIComponent(`Portal:${user.username}`);
    const uri = `otpauth://totp/${label}?secret=${secret}&issuer=Portal`;
    await setCookie(SETUP_COOKIE, token, 15 * 60);
    return {
      error: "",
      setup: { uri, secret, qr: await QRCode.toDataURL(uri, { width: 400 }) },
    };
  }

  await logAccess(user, "Signed in");
  await setCookie(SESSION_COOKIE, token, result.ExpiresIn);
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
    if (ChallengeName === "SOFTWARE_TOKEN_MFA" && Session) {
      return {
        error: "",
        username,
        challenge: {
          username: ChallengeParameters?.USER_ID_FOR_SRP ?? username,
          session: Session,
        },
      };
    }
    if (ChallengeName) {
      console.error("Unsupported Cognito challenge:", ChallengeName);
    }
    const next = await startSession(AuthenticationResult);
    if (next) return { ...next, username };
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

const readCode = (formData: FormData) =>
  String(formData.get("code") ?? "").replace(/\s/g, "");
const WRONG_CODE =
  "That code isn't right. Wait for your app to show a new one, then try again.";
const TOO_LONG = "That took too long. Reload the page and sign in again.";

/** Checks the code from someone's authenticator app, then signs them in. */
export async function enterCode(
  { username, session }: NonNullable<LoginState["challenge"]>,
  _previousError: string,
  formData: FormData,
): Promise<string> {
  const code = readCode(formData);
  if (!/^\d{6}$/.test(code)) return "Enter the 6 digits from your app.";
  const hash = secretHash(username);
  try {
    const { AuthenticationResult } = await cognito.send(
      new RespondToAuthChallengeCommand({
        ChallengeName: "SOFTWARE_TOKEN_MFA",
        ClientId: process.env.COGNITO_CLIENT_ID,
        Session: session,
        ChallengeResponses: {
          USERNAME: username,
          SOFTWARE_TOKEN_MFA_CODE: code,
          ...(hash && { SECRET_HASH: hash }),
        },
      }),
    );
    const next = await startSession(AuthenticationResult, true);
    if (next) return next.error || TOO_LONG;
  } catch (error) {
    const { name } = error as Error;
    console.error("Checking a sign-in code failed:", name);
    if (name === "CodeMismatchException" || name === "ExpiredCodeException") {
      return WRONG_CODE;
    }
    if (name === "NotAuthorizedException") return TOO_LONG;
    return "Something went wrong. Please try again.";
  }
  redirect("/dashboard");
}

/** Links the authenticator app that startSession offered, then signs in. */
export async function finishSetup(
  _previousError: string,
  formData: FormData,
): Promise<string> {
  const code = readCode(formData);
  if (!/^\d{6}$/.test(code)) return "Enter the 6 digits from your app.";
  const jar = await cookies();
  const token = jar.get(SETUP_COOKIE)?.value;
  try {
    const user = token && (await loadUser(token));
    if (!user) return TOO_LONG;
    const { Status } = await cognito.send(
      new VerifySoftwareTokenCommand({ AccessToken: token, UserCode: code }),
    );
    if (Status !== "SUCCESS") return WRONG_CODE;
    await cognito.send(
      new SetUserMFAPreferenceCommand({
        AccessToken: token,
        SoftwareTokenMfaSettings: { Enabled: true, PreferredMfa: true },
      }),
    );
    await recordTwoStep(token);
    await logAccess(user, "Set up two-step sign-in");
    await logAccess(user, "Signed in");
    // The token's own expiry still applies, so the cookie can outlast it.
    await setCookie(SESSION_COOKIE, token, 60 * 60);
    jar.delete(SETUP_COOKIE);
  } catch (error) {
    const { name } = error as Error;
    console.error("Setting up two-step sign-in failed:", name);
    if (
      name === "EnableSoftwareTokenMFAException" ||
      name === "CodeMismatchException"
    ) {
      return WRONG_CODE;
    }
    if (name === "NotAuthorizedException") return TOO_LONG;
    return "Something went wrong. Please try again.";
  }
  redirect("/dashboard");
}

/** Replaces a temporary password, then signs the person in. */
export async function setFirstPassword(
  { username, session, missing }: NonNullable<LoginState["firstSignIn"]>,
  _previous: { error: string; setup?: TwoStepSetup },
  formData: FormData,
): Promise<{ error: string; setup?: TwoStepSetup }> {
  const fail = (error: string) => ({ error });
  const password = String(formData.get("password") ?? "");
  if (password !== formData.get("confirm")) {
    return fail("The passwords don't match.");
  }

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
    const next = await startSession(AuthenticationResult);
    if (next) return next;
  } catch (error) {
    const { name } = error as Error;
    console.error("Setting a first password failed:", name);
    if (name === "InvalidPasswordException") return fail(PASSWORD_RULES);
    if (name === "InvalidParameterException") {
      return fail(
        "Check each answer. A phone number needs its country code, like +15555550123.",
      );
    }
    if (name === "NotAuthorizedException") {
      return fail(
        "That took too long. Reload the page and sign in again with your temporary password.",
      );
    }
    return fail("Something went wrong. Please try again.");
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
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(SETUP_COOKIE);
  redirect("/");
}
