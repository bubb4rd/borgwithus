import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { posthog } from "../lib/posthog";

const AuthContext = createContext(null);

const OFFLINE_MESSAGE = "Accounts are offline right now. Try again later.";

function friendlyAuthError(error) {
  const message = error?.message ?? "";
  if (/invalid login credentials/i.test(message)) return "That email and password don't match.";
  if (/already registered|already been registered/i.test(message)) {
    return "There's already an account with that email. Log in instead.";
  }
  if (/email not confirmed/i.test(message)) return "Confirm your email first, then log in.";
  if (/password should be at least/i.test(message)) return "Passwords need at least 8 characters.";
  if (/different from the old password/i.test(message)) return "That's your current password. Pick a new one.";
  if (/auth session missing/i.test(message)) return "That reset link expired. Ask for a new one.";
  if (/rate limit|too many|only request this after/i.test(message)) return "Too many tries. Give it a minute.";
  return message || "Something went wrong. Try again.";
}

// Throws the site's copy for an auth error; `unconfirmed` marks a login blocked on email
// confirmation, so the page can offer to send the email again.
function authFailure(error) {
  const failure = new Error(friendlyAuthError(error));
  failure.unconfirmed = /email not confirmed/i.test(error?.message ?? "");
  return failure;
}

const confirmRedirect = () => `${window.location.origin}/login`;

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(!supabase);
  // Whose admin check this is, so a stale answer never applies to the next member.
  const [adminCheck, setAdminCheck] = useState({ userId: null, isAdmin: false });
  const userId = session?.user?.id ?? null;
  const email = session?.user?.email ?? null;
  const name = session?.user?.user_metadata?.name ?? null;

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSession(data?.session ?? null);
        setReady(true);
      })
      .catch(() => {
        if (active) setReady(true);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      // Unlink this browser from the member, so the next visitor's events aren't theirs.
      if (event === "SIGNED_OUT") posthog?.reset();
      setSession(next);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (userId) posthog?.identify(userId, { email, name });
  }, [userId, email, name]);

  useEffect(() => {
    if (!supabase || !userId) return undefined;
    let active = true;
    supabase
      .rpc("is_borg_admin")
      .then(({ data, error }) => {
        if (active) setAdminCheck({ userId, isAdmin: !error && data === true });
      })
      .catch(() => {
        if (active) setAdminCheck({ userId, isAdmin: false });
      });
    return () => {
      active = false;
    };
  }, [userId]);

  const value = useMemo(() => {
    const user = session?.user ?? null;
    let isAdmin = false;
    // null while the check for this member is in flight.
    if (user) isAdmin = adminCheck.userId === user.id ? adminCheck.isAdmin : null;

    return {
      user,
      ready,
      online: Boolean(supabase),
      isAdmin,
      displayName: user
        ? user.user_metadata?.name?.trim() || user.email?.split("@")[0] || "Member"
        : null,

      async logIn(email, password) {
        if (!supabase) throw new Error(OFFLINE_MESSAGE);
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw authFailure(error);
      },

      // Resolves to true when the account still needs its email confirmed before logging in.
      async register(name, email, password) {
        if (!supabase) throw new Error(OFFLINE_MESSAGE);
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { name }, emailRedirectTo: confirmRedirect() },
        });
        if (error) throw authFailure(error);
        return !data.session;
      },

      async resendConfirmation(email) {
        if (!supabase) throw new Error(OFFLINE_MESSAGE);
        const { error } = await supabase.auth.resend({
          type: "signup",
          email,
          options: { emailRedirectTo: confirmRedirect() },
        });
        if (error) throw authFailure(error);
      },

      // The link signs the member in on /reset-password, where they pick a new password.
      async requestPasswordReset(email) {
        if (!supabase) throw new Error(OFFLINE_MESSAGE);
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw authFailure(error);
      },

      async updatePassword(password) {
        if (!supabase) throw new Error(OFFLINE_MESSAGE);
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw authFailure(error);
      },

      async logOut() {
        await supabase?.auth.signOut();
      },
    };
  }, [session, ready, adminCheck]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
