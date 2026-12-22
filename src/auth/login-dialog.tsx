"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useAuth } from "./auth-context";
import { useLogin } from "./login-context";
import { OTP_LENGTH, OTP_PATTERN } from "./otp";

const LoginDialogView = dynamic(() => import("./login-dialog-view"), {
  ssr: false, loading: () => <span role="status">در حال آماده‌سازی ورود…</span>,
});

type LoginDialogContextValue = {
  /** Open the login modal; runs onSuccess after a successful login. */
  openLogin: (onSuccess?: () => void) => void;
};

const LoginDialogContext = createContext<LoginDialogContextValue | null>(null);

export function useLoginDialog(): LoginDialogContextValue {
  const ctx = useContext(LoginDialogContext);
  if (!ctx) throw new Error("useLoginDialog must be used within LoginDialogProvider");
  return ctx;
}
export function LoginDialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const onSuccessRef = useRef<(() => void) | null>(null);
  const wasOpenRef = useRef(false);
  const { status } = useAuth();
  const login = useLogin();
  const { code, step, isSubmitting, verifyCode, reset } = login;
  const lastTriedRef = useRef("");

  const openLogin = useCallback((onSuccess?: () => void) => {
    onSuccessRef.current = onSuccess ?? null;
    reset();
    setLoaded(true);
    setOpen(true);
  }, [reset]);

  const close = useCallback(() => { setOpen(false); reset(); }, [reset]);

  useEffect(() => {
    if (open) wasOpenRef.current = true;
    if (wasOpenRef.current && status === "authenticated") {
      wasOpenRef.current = false;
      const cb = onSuccessRef.current;
      onSuccessRef.current = null;
      setOpen(false);
      reset();
      cb?.();
    }
  }, [status, open, reset]);

  useEffect(() => {
    if (code.length < OTP_LENGTH) { lastTriedRef.current = ""; return; }
    if (OTP_PATTERN.test(code) && step === "code-sent" && !isSubmitting && code !== lastTriedRef.current) {
      lastTriedRef.current = code;
      void verifyCode(code);
    }
  }, [code, step, isSubmitting, verifyCode]);

  return <LoginDialogContext.Provider value={{ openLogin }}>
    {children}
    {loaded && <LoginDialogView open={open} close={close} login={login} />}
  </LoginDialogContext.Provider>;
}
