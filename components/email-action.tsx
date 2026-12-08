'use client';

import { useEffect, useRef, useState } from 'react';
import { submitEmailAction, tokenFromFragment } from '../lib/account-links';
import './email-action.css';

export default function EmailAction({ action }: { action: 'verify-email' | 'reset-password' }) {
  const token = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const reset = action === 'reset-password';

  useEffect(() => {
    if (window.location.hash) token.current = tokenFromFragment(window.location.hash);
    if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search);
    setReady(true);
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token.current || busy) return;
    if (reset && password !== confirm) { setMessage('Dono passwords same hone chahiye.'); return; }
    setBusy(true); setMessage('');
    try {
      await submitEmailAction(action, reset ? { token: token.current, password } : { token: token.current });
      token.current = null; setPassword(''); setConfirm(''); setDone(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Request poori nahi hui.');
    } finally { setBusy(false); }
  }

  return <main className="email-action-page"><section className="email-action-card">
    <a href="/" className="email-action-brand">StreamHub</a>
    <h1>{reset ? 'Naya password' : 'Email verify karo'}</h1>
    {!ready ? <p>Link check ho raha hai…</p> : done ? <p role="status">{reset ? 'Password badal gaya. Ab naye password se sign in karo.' : 'Email verify ho gaya.'}</p> : !token.current ? <p role="alert">Yeh link valid nahi hai. Email se poora link khol kar phir koshish karo.</p> :
      <form onSubmit={submit}>
        <p>{reset ? 'Apne account ke liye naya password chuno.' : 'Apne account ka email verify karne ke liye neeche button dabao.'}</p>
        {reset && <><label>Naya password<input type="password" autoComplete="new-password" minLength={12} maxLength={256} required value={password} onChange={e => setPassword(e.target.value)} /></label>
          <label>Dobara password<input type="password" autoComplete="new-password" minLength={12} maxLength={256} required value={confirm} onChange={e => setConfirm(e.target.value)} /></label>
          <p>Kam se kam 12 characters rakho.</p></>}
        {message && <p role="alert">{message}</p>}
        <button disabled={busy}>{busy ? 'Please wait…' : reset ? 'Password badlo' : 'Email verify karo'}</button>
      </form>}
    <a className="email-action-home" href="/">StreamHub par wapas jao</a>
  </section></main>;
}
