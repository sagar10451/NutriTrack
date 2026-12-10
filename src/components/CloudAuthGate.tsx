import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import type { Session } from '@supabase/supabase-js';
import { allowCachedOfflineSession, clearRemoteSyncSession, initializeRemoteSync, refreshAuthenticatedData } from '../services/remoteSync';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import { disconnectWebPush, refreshWebPushDevice } from '../services/webPush';

interface AuthContextValue {
  session: Session | null;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useCloudAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useCloudAuth must be used inside CloudAuthGate.');
  return value;
}

interface Props { children: ReactNode; }

export default function CloudAuthGate({ children }: Props) {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncReady, setSyncReady] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [syncAttempt, setSyncAttempt] = useState(0);

  useEffect(() => {
    if (Capacitor.isNativePlatform() || !supabase) return;
    let alive = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!alive) return;
      if (error) setSyncError(error.message);
      setSession(data.session);
      setAuthReady(true);
    }).catch(error => {
      if (alive) { setSyncError(error instanceof Error ? error.message : 'Could not check your sign-in.'); setAuthReady(true); }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) { clearRemoteSyncSession(); setSyncReady(false); }
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    if (!session) { setSyncReady(false); return; }
    let alive = true;
    setSyncReady(false);
    setSyncError('');
    initializeRemoteSync(session.user.id).then(() => {
      if (alive) setSyncReady(true);
    }).catch(error => {
      if (alive && !navigator.onLine && allowCachedOfflineSession(session.user.id)) setSyncReady(true);
      else if (alive) setSyncError(error instanceof Error ? error.message : 'Cloud sync could not start.');
    });
    return () => { alive = false; };
  }, [session?.user.id, syncAttempt]);

  useEffect(() => {
    if (Capacitor.isNativePlatform() || !syncReady) return;
    const refresh = () => { if (document.visibilityState === 'visible' && navigator.onLine) void refreshAuthenticatedData().catch(error => console.warn('Cloud refresh failed:', error)); };
    const realtime = supabase?.channel(`nutritrack-${session?.user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_app_data', filter: `user_id=eq.${session?.user.id}` }, refresh)
      .subscribe();
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
      if (realtime) void supabase?.removeChannel(realtime);
    };
  }, [syncReady, session?.user.id]);

  useEffect(() => {
    const userId = session?.user.id;
    if (!userId || !syncReady) return;
    const refreshDevice = () => {
      if (navigator.onLine && document.visibilityState === 'visible') {
        void refreshWebPushDevice(userId).catch(() => console.warn('Could not refresh this device’s notification settings.'));
      }
    };
    refreshDevice();
    document.addEventListener('visibilitychange', refreshDevice);
    window.addEventListener('online', refreshDevice);
    return () => {
      document.removeEventListener('visibilitychange', refreshDevice);
      window.removeEventListener('online', refreshDevice);
    };
  }, [syncReady, session?.user.id]);

  const signOut = async () => {
    if (session) {
      await disconnectWebPush(session.user.id).catch(() => console.warn('Could not disconnect this device from Web Push.'));
    }
    clearRemoteSyncSession();
    await supabase?.auth.signOut();
  };

  if (Capacitor.isNativePlatform()) return <AuthContext.Provider value={{ session: null, signOut: async () => undefined }}>{children}</AuthContext.Provider>;
  if (!isSupabaseConfigured) return <AuthContext.Provider value={{ session: null, signOut: async () => undefined }}>
    <div className="border-b border-warning-yellow/30 bg-warning-yellow/10 px-4 py-2 text-center text-xs text-warning-yellow" role="status">
      Local preview: cloud sync isn’t configured yet. Data stays in this browser.
    </div>
    {children}
  </AuthContext.Provider>;
  if (!authReady) return <LoadingMessage>Checking your account…</LoadingMessage>;
  if (session && !syncReady) return <LoadingMessage>
    <span>{syncError || 'Syncing your data…'}</span>
    {syncError && <div className="mt-4 flex justify-center gap-2"><button className="btn btn-primary" onClick={() => setSyncAttempt(value => value + 1)}>Try again</button><button className="btn btn-secondary" onClick={() => { void signOut(); }}>Sign out</button></div>}
  </LoadingMessage>;

  if (!session) return <SignInScreen />;
  return <AuthContext.Provider value={{ session, signOut }}>{children}</AuthContext.Provider>;
}

function LoadingMessage({ children }: { children: ReactNode }) {
  return <main className="min-h-screen grid place-items-center px-5 text-center text-text-secondary"><div>{children}</div></main>;
}

function SignInScreen() {
  const [createAccount, setCreateAccount] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setMessage(''); setError('');
    try {
      if (createAccount) {
        const { data, error: signUpError } = await supabase.auth.signUp({ email: email.trim(), password });
        if (signUpError) throw signUpError;
        if (!data.session) setMessage('Check your email to confirm your account, then sign in.');
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (signInError) throw signInError;
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Sign-in failed. Please try again.');
    } finally { setBusy(false); }
  };

  return <main className="min-h-screen grid place-items-center px-5 py-10">
    <section className="card card-violet w-full max-w-sm space-y-5">
      <div><h1 className="text-xl font-bold text-text-primary">NutriTrack</h1><p className="mt-1 text-sm text-text-secondary">Sign in to sync your tracker between devices.</p></div>
      <form className="space-y-3" onSubmit={event => { void submit(event); }}>
        <label className="block text-sm text-text-secondary">Email<input className="input mt-1" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} /></label>
        <label className="block text-sm text-text-secondary">Password<input className="input mt-1" type="password" minLength={8} autoComplete={createAccount ? 'new-password' : 'current-password'} required value={password} onChange={event => setPassword(event.target.value)} /></label>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        {message && <p className="text-sm text-success" role="status">{message}</p>}
        <button className="btn btn-primary w-full" type="submit" disabled={busy}>{busy ? 'Please wait…' : createAccount ? 'Create account' : 'Sign in'}</button>
      </form>
      <button className="w-full text-sm text-accent-primary" type="button" onClick={() => { setCreateAccount(value => !value); setMessage(''); setError(''); }}>{createAccount ? 'Already have an account? Sign in' : 'Create your account'}</button>
    </section>
  </main>;
}
