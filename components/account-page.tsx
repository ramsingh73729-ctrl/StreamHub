'use client';
import { useState } from 'react';
import { accountRequest, parseSession, type AccountSession } from '../lib/account-client';
import './email-action.css';

type Mode = 'login' | 'register' | 'forgot-password';
export default function AccountPage() {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [session, setSession] = useState<AccountSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      if (mode === 'login') {
        setSession(parseSession(await accountRequest('login', { email, password })));
        setPassword('');
      } else if (mode === 'register') {
        await accountRequest('register', { email, password, displayName: name });
        setPassword(''); setMessage('Agar account ban sakta hai, verification email bheji jayegi.');
      } else {
        await accountRequest('forgot-password', { email });
        setMessage('Agar account eligible hai, reset email bheji jayegi.');
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Request poori nahi hui.'); }
    finally { setBusy(false); }
  }

  async function signOut(all: boolean) {
    if (!session || busy) return;
    setBusy(true); setMessage('');
    try {
      await accountRequest(all ? 'logout-all' : 'logout', undefined, all ? session.accessToken : undefined);
      setSession(null); setMessage('Sign out ho gaya.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Sign out nahi hua.'); }
    finally { setBusy(false); }
  }

  async function resumeSession() {
    if (busy) return;
    setBusy(true); setMessage('');
    try { setSession(parseSession(await accountRequest('refresh'))); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Session nahi mila.'); }
    finally { setBusy(false); }
  }

  function changeMode(next: Mode) { setMode(next); setMessage(''); setPassword(''); }
  return <main className="email-action-page"><section className="email-action-card">
    <a href="/streamhub" className="email-action-brand">StreamHub</a>
    <h1>{session ? 'Tumhara account' : mode === 'register' ? 'Account banao' : mode === 'forgot-password' ? 'Password bhool gaye?' : 'Sign in'}</h1>
    {session ? <><p>Signed in: {session.user.displayName} ({session.user.email})</p>
      <p><a href="/upload">Upload a private video draft</a></p>
      <button disabled={busy} onClick={() => signOut(false)}>Is device se sign out</button>
      <button className="account-secondary" disabled={busy} onClick={() => signOut(true)}>Sab devices se sign out</button></> :
      <form onSubmit={submit}>
        {mode === 'register' && <label>Naam<input autoComplete="name" required maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label>}
        <label>Email<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} /></label>
        {mode !== 'forgot-password' && <label>Password<input type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={12} maxLength={256} required value={password} onChange={e => setPassword(e.target.value)} /></label>}
        {mode === 'register' && <p>Password mein kam se kam 12 characters chahiye.</p>}
        <button disabled={busy}>{busy ? 'Please wait…' : mode === 'register' ? 'Account banao' : mode === 'forgot-password' ? 'Reset link bhejo' : 'Sign in'}</button>
        <div className="account-switches">{mode !== 'login' && <button type="button" disabled={busy} onClick={() => changeMode('login')}>Sign in</button>}{mode !== 'register' && <button type="button" disabled={busy} onClick={() => changeMode('register')}>Naya account</button>}{mode !== 'forgot-password' && <button type="button" disabled={busy} onClick={() => changeMode('forgot-password')}>Password bhool gaye?</button>}{mode === 'login' && <button type="button" disabled={busy} onClick={resumeSession}>Pehle wala session kholo</button>}</div>
      </form>}
    {message && <p role="status">{message}</p>}
    <a className="email-action-home" href="/streamhub">StreamHub par wapas jao</a>
  </section></main>;
}
