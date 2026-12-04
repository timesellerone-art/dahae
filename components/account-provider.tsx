"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AccountGate } from "@/components/account-gate";
import { clearPending, readAccount, readPending, restoreAccount, savePending, subscribeAccount, type AuthPending, type OrbaAccount } from "@/lib/account";

type AccountContextValue = {
  account: OrbaAccount | null;
  ready: boolean;
  requestAccount: (pending: AuthPending) => boolean;
};

const AccountContext = createContext<AccountContextValue>({
  account: null,
  ready: false,
  requestAccount: () => false,
});

export function useAccount() {
  return useContext(AccountContext);
}

export function useAuthResume(handler: (pending: AuthPending) => void) {
  useEffect(() => {
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<AuthPending>).detail;
      if (detail) handler(detail);
    };
    window.addEventListener("orba-auth-resume", listener);
    return () => window.removeEventListener("orba-auth-resume", listener);
  }, [handler]);
}

export function AccountProvider({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<OrbaAccount | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    void restoreAccount().then((saved) => {
      setAccount(saved);
      setReady(true);
    });
    const stop = subscribeAccount(() => setAccount(readAccount()));
    return () => {
      stop();
    };
  }, []);

  useEffect(() => {
    if (!account) return;
    const pending = readPending();
    if (!pending) return;
    clearPending();
    window.dispatchEvent(new CustomEvent<AuthPending>("orba-auth-resume", { detail: pending }));
  }, [account]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get("authError");
    if (!authError || readAccount()) return;
    setNotice(authError);
    setOpen(true);
    params.delete("authError");
    const query = params.toString();
    const next = `${window.location.pathname}${query ? `?${query}` : ""}`;
    window.history.replaceState(null, "", next);
  }, []);

  const requestAccount = useCallback((pending: AuthPending) => {
    if (readAccount()) return true;
    savePending(pending);
    setNotice("");
    setOpen(true);
    return false;
  }, []);

  return (
    <AccountContext.Provider value={{ account, ready, requestAccount }}>
      {children}
      {open && !account ? (
        <AccountGate
          notice={notice}
          onClose={() => {
            setOpen(false);
            setNotice("");
          }}
        />
      ) : null}
    </AccountContext.Provider>
  );
}
