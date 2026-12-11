"use client";

import { useState } from "react";
import { signInWithPopup, signOut } from "firebase/auth";
import { getFirebaseAuth, googleProvider, isFirebaseConfigured } from "@/lib/firebase";
import { clearSession, loginWithFirebase } from "@/lib/session";
import type { Session } from "@/lib/types";

export function FirebaseLoginForm({
  session,
  onAuthenticated,
}: {
  session: Session | null;
  onAuthenticated: (session: Session | null) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (!isFirebaseConfigured) {
    return (
      <p style={{ margin: "8px 0 0", fontSize: 12, opacity: 0.72 }}>
        Firebase sign-in is disabled until NEXT_PUBLIC_FIREBASE_API_KEY and NEXT_PUBLIC_FIREBASE_PROJECT_ID are configured.
      </p>
    );
  }

  const handleSignIn = async () => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    try {
      setLoading(true);
      setError("");
      const result = await signInWithPopup(auth, googleProvider);
      const idToken = await result.user.getIdToken();
      const nextSession = await loginWithFirebase(idToken);
      onAuthenticated(nextSession);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Firebase sign-in failed");
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    const auth = getFirebaseAuth();
    if (auth) await signOut(auth).catch(() => undefined);
    clearSession();
    onAuthenticated(null);
  };

  return (
    <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      {session?.provider === "firebase" ? (
        <button
          type="button"
          className="touch"
          onClick={handleSignOut}
          style={{
            border: "1px solid rgba(255,255,255,.35)",
            borderRadius: 10,
            padding: "0 14px",
            background: "rgba(255,255,255,.12)",
            color: "white",
            fontSize: 13,
          }}
        >
          Firebase Signed In · Sign out
        </button>
      ) : (
        <button
          type="button"
          className="touch"
          disabled={loading}
          onClick={handleSignIn}
          style={{
            border: 0,
            borderRadius: 10,
            padding: "0 16px",
            background: "white",
            color: "var(--forest)",
            fontWeight: 600,
            fontSize: 13,
          }}
        >
          {loading ? "Signing in..." : "Sign in with Google (Firebase)"}
        </button>
      )}
      {error && (
        <p role="alert" style={{ color: "#ffd3c9", fontSize: 12, margin: 0 }}>
          {error}
        </p>
      )}
    </div>
  );
}
