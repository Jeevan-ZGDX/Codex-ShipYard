"use client";

import { useEffect, useRef, useState } from "react";
import { loginWithGoogle } from "@/lib/session";
import type { Session } from "@/lib/types";

type GoogleCredentialResponse = { credential: string };
type GoogleApi = {
  accounts: {
    id: {
      initialize: (config: { client_id: string; callback: (response: GoogleCredentialResponse) => void }) => void;
      renderButton: (element: HTMLElement, options: { theme: "outline" | "filled_blue"; size: "large"; width: number }) => void;
    };
  };
};

declare global {
  interface Window { google?: GoogleApi; }
}

export function GoogleLoginForm({ onAuthenticated }: { onAuthenticated: (session: Session) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

  useEffect(() => {
    if (!clientId || !container.current) return;
    const render = () => {
      if (!window.google || !container.current) return;
      window.google.accounts.id.initialize({ client_id: clientId, callback: async ({ credential }) => {
        try {
          setError("");
          onAuthenticated(await loginWithGoogle(credential));
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : "Google sign-in failed");
        }
      } });
      container.current.replaceChildren();
      window.google.accounts.id.renderButton(container.current, { theme: "outline", size: "large", width: 280 });
    };
    if (window.google) render();
    else {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.onload = render;
      document.head.appendChild(script);
      return () => script.remove();
    }
  }, [clientId, onAuthenticated]);

  if (!clientId) return <p style={{ margin: "8px 0 0", fontSize: 12, opacity: .72 }}>Google sign-in is disabled until NEXT_PUBLIC_GOOGLE_CLIENT_ID is configured.</p>;
  return <div style={{ marginTop: 14 }}><div ref={container} aria-label="Sign in with Google" />{error && <p role="alert" style={{ color: "#ffd3c9", fontSize: 12, margin: "8px 0 0" }}>{error}</p>}</div>;
}
