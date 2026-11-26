"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Link from "next/link";
import { useSignIn, useSignUp } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuthDialog } from "./AuthDialogProvider";

function getClerkError(error: unknown, fallback: string) {
  if (typeof error === "object" && error !== null && "errors" in error) {
    const err = error as {
      errors?: { longMessage?: string; message?: string }[];
    };
    return err.errors?.[0]?.longMessage || err.errors?.[0]?.message || fallback;
  }
  return fallback;
}

export default function SignUpDialog({
  onSwitchToSignIn,
}: {
  onSwitchToSignIn?: () => void;
}) {
  const router = useRouter();
  const { closeDialog } = useAuthDialog();
  const { isLoaded: isSignUpLoaded, signUp, setActive: setSignUpActive } =
    useSignUp();
  const { isLoaded: isSignInLoaded, signIn } = useSignIn();

  const [email, setEmail] = useState("");
  const [pwd, setPwd] = useState("");
  const [code, setCode] = useState("");
  const [pendingVerification, setPendingVerification] = useState(false);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isOAuthLoading, setIsOAuthLoading] = useState(false);

  async function completeAuth(sessionId: string | null) {
    if (!sessionId) {
      setError("Sign up completed but no session was created. Please sign in.");
      return;
    }
    if (!setSignUpActive) {
      setError("Authentication is not ready yet. Please try again.");
      return;
    }
    await setSignUpActive({ session: sessionId });
    closeDialog();
    router.refresh();
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!isSignUpLoaded || !signUp || isSubmitting) return;

    setError("");
    setIsSubmitting(true);

    try {
      const result = await signUp.create({
        emailAddress: email,
        password: pwd,
      });

      if (result.status === "complete") {
        await completeAuth(result.createdSessionId);
        return;
      }

      if (result.status === "missing_requirements") {
        const needsEmailVerification =
          result.unverifiedFields?.includes("email_address") ||
          result.verifications?.emailAddress?.status !== "verified";

        if (needsEmailVerification) {
          await signUp.prepareEmailAddressVerification({
            strategy: "email_code",
          });
          setPendingVerification(true);
          return;
        }
      }

      setError(
        "Additional sign-up steps are required. Please check your Clerk configuration or try signing in."
      );
      console.warn("Sign up incomplete:", result.status, result);
    } catch (err: unknown) {
      setError(getClerkError(err, "Failed to create account"));
      console.error("Clerk sign up error:", err);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleVerify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!isSignUpLoaded || !signUp || isSubmitting) return;

    setError("");
    setIsSubmitting(true);

    try {
      const result = await signUp.attemptEmailAddressVerification({
        code: code.trim(),
      });

      if (result.status === "complete") {
        await completeAuth(result.createdSessionId);
        return;
      }

      setError("Verification is not complete yet. Please check the code and try again.");
      console.warn("Verification incomplete:", result.status, result);
    } catch (err: unknown) {
      setError(getClerkError(err, "Invalid or expired verification code"));
      console.error("Clerk verification error:", err);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleGoogle() {
    if (!isSignInLoaded || !signIn || isOAuthLoading) return;
    setError("");
    setIsOAuthLoading(true);
    try {
      await signIn.authenticateWithRedirect({
        strategy: "oauth_google",
        redirectUrl: "/sso-callback",
        redirectUrlComplete: "/",
      });
    } catch (err: unknown) {
      setError(getClerkError(err, "Google sign up failed. Please try again."));
      setIsOAuthLoading(false);
      console.error("Clerk Google OAuth error:", err);
    }
  }

  return (
    <form
      onSubmit={pendingVerification ? handleVerify : handleSubmit}
      className="bg-muted w-full max-w-sm overflow-hidden rounded-[calc(var(--radius)+.125rem)] border shadow-md shadow-zinc-950/5 dark:[--color-muted:var(--color-zinc-900)]"
    >
      <div className="bg-background -m-px rounded-[calc(var(--radius)+.125rem)] border p-8 pb-6">
        <div className="text-center">
          <Link href="/" aria-label="go home" className="mx-auto block w-fit">
            <img src="/logo.png" alt="Handla logo" className="size-10" />
          </Link>
          <h1 className="mb-1 mt-4 text-xl font-semibold">
            {pendingVerification ? "Verify your email" : "Create a Handla Account"}
          </h1>
          <p className="text-sm">
            {pendingVerification
              ? `Enter the code sent to ${email}`
              : "Welcome! Create an account to get started"}
          </p>
        </div>

        <div className="mt-6 space-y-6">
          {!pendingVerification ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="signup-email" className="block text-sm">
                  Email
                </Label>
                <Input
                  type="email"
                  required
                  id="signup-email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={isSubmitting || isOAuthLoading}
                  autoComplete="email"
                />
              </div>

              <div className="space-y-0.5">
                <Label htmlFor="signup-password" className="text-sm">
                  Password
                </Label>
                <Input
                  type="password"
                  required
                  id="signup-password"
                  value={pwd}
                  onChange={(e) => setPwd(e.target.value)}
                  disabled={isSubmitting || isOAuthLoading}
                  autoComplete="new-password"
                />
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="signup-code" className="block text-sm">
                Verification code
              </Label>
              <Input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                id="signup-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                disabled={isSubmitting}
              />
              <Button
                type="button"
                variant="link"
                className="h-auto px-0 text-sm"
                disabled={isSubmitting || !isSignUpLoaded}
                onClick={async () => {
                  if (!isSignUpLoaded || !signUp || isSubmitting) return;
                  setError("");
                  setIsSubmitting(true);
                  try {
                    await signUp.prepareEmailAddressVerification({
                      strategy: "email_code",
                    });
                  } catch (err: unknown) {
                    setError(getClerkError(err, "Failed to resend code"));
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
              >
                Resend code
              </Button>
            </div>
          )}

          {error && <p className="text-red-500 text-sm">{error}</p>}

          <Button
            className="w-full cursor-pointer"
            type="submit"
            disabled={isSubmitting || isOAuthLoading}
          >
            {isSubmitting
              ? "Please wait..."
              : pendingVerification
                ? "Verify Email"
                : "Sign Up"}
          </Button>
        </div>

        {!pendingVerification && (
          <>
            <div className="my-6 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
              <hr className="border-dashed" />
              <span className="text-muted-foreground text-xs">Or continue with</span>
              <hr className="border-dashed" />
            </div>

            <div className="grid grid-cols-1">
              <Button
                className="cursor-pointer"
                type="button"
                variant="outline"
                disabled={isSubmitting || isOAuthLoading}
                onClick={handleGoogle}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="0.98em"
                  height="1em"
                  viewBox="0 0 256 262"
                >
                  <path
                    fill="#4285f4"
                    d="M255.878 133.451c0-10.734-.871-18.567-2.756-26.69H130.55v48.448h71.947c-1.45 12.04-9.283 30.172-26.69 42.356l-.244 1.622l38.755 30.023l2.685.268c24.659-22.774 38.875-56.282 38.875-96.027"
                  />
                  <path
                    fill="#34a853"
                    d="M130.55 261.1c35.248 0 64.839-11.605 86.453-31.622l-41.196-31.913c-11.024 7.688-25.82 13.055-45.257 13.055c-34.523 0-63.824-22.773-74.269-54.25l-1.531.13l-40.298 31.187l-.527 1.465C35.393 231.798 79.49 261.1 130.55 261.1"
                  />
                  <path
                    fill="#fbbc05"
                    d="M56.281 156.37c-2.756-8.123-4.351-16.827-4.351-25.82c0-8.994 1.595-17.697 4.206-25.82l-.073-1.73L15.26 71.312l-1.335.635C5.077 89.644 0 109.517 0 130.55s5.077 40.905 13.925 58.602z"
                  />
                  <path
                    fill="#eb4335"
                    d="M130.55 50.479c24.514 0 41.05 10.589 50.479 19.438l36.844-35.974C195.245 12.91 165.798 0 130.55 0C79.49 0 35.393 29.301 13.925 71.947l42.211 32.783c10.59-31.477 39.891-54.251 74.414-54.251"
                  />
                </svg>
                <span>{isOAuthLoading ? "Redirecting..." : "Google"}</span>
              </Button>
            </div>
          </>
        )}
      </div>

      <div className="p-3">
        <p className="text-accent-foreground text-center text-sm">
          Already have an account?
          <Button
            variant="link"
            className="px-2 cursor-pointer"
            type="button"
            onClick={onSwitchToSignIn}
            disabled={isSubmitting || isOAuthLoading}
          >
            Sign in
          </Button>
        </p>
      </div>
    </form>
  );
}
