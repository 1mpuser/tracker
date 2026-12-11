import { Action, ActionPanel, Detail, Form, showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { login, SignInRequired, today } from "./api";

export function message(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

export function useLoad<T>(load: () => Promise<T>) {
  const [revision, setRevision] = useState(0);
  const [state, set] = useState<{ load: typeof load; revision: number; value?: T; error?: Error }>();
  useEffect(() => {
    let active = true;
    load().then(value => { if (active) set({ load, revision, value }); },
      error => { if (active) set({ load, revision, error }); });
    return () => { active = false; };
  }, [load, revision]);
  const current = state?.load === load && state.revision === revision ? state : undefined;
  return { ...current, loading: !current, reload: () => setRevision(n => n + 1) };
}

export function useOperation() {
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  async function run(work: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    try { await work(); }
    catch (e) { await showToast(Toast.Style.Failure, message(e)); }
    finally { locked.current = false; setBusy(false); }
  }
  return { busy, run };
}

function Login({ done }: { done: () => void }) {
  const { busy, run } = useOperation();
  return <Form navigationTitle="Вход в PerfTracker" isLoading={busy} actions={<ActionPanel>
    <Action.SubmitForm title="Войти" onSubmit={(v: {email: string; password: string}) => run(async () => {
      await login(v.email, v.password);
      done();
    })} />
  </ActionPanel>}>
    <Form.TextField id="email" title="Почта" />
    <Form.PasswordField id="password" title="Пароль" />
  </Form>;
}

export function LoadView<T>({ load, children }: { load: () => Promise<T>; children: (value: T, reload: () => void) => ReactNode }) {
  const state = useLoad(load);
  if (state.error instanceof SignInRequired) return <Login done={state.reload} />;
  if (state.error) return <Detail markdown={message(state.error)} actions={<ActionPanel><Action title="Повторить" onAction={state.reload} /></ActionPanel>} />;
  if (state.loading) return <Detail isLoading markdown="" />;
  return <>{children(state.value as T, state.reload)}</>;
}

export function WithDate({ children }: { children: (date: string) => ReactNode }) {
  return <LoadView load={today}>{children}</LoadView>;
}

export function useDatedLoad<T>(date: string, load: (date: string) => Promise<T>) {
  return useCallback(() => load(date), [date, load]);
}
