'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { DiscoveryHeader } from './discovery-shared';
import { fileError, readDrafts, writeDraft, type Draft } from '../../lib/streamhub/drafts';
import {
  cancelUploadSession,
  createOwnedChannel,
  createUploadSession,
  listOwnedChannels,
  uploadFileResumable,
  type OwnedChannel,
} from '../../lib/streamhub/upload-api';

const steps = ['Select file', 'Details', 'Video elements', 'Checks', 'Visibility'];
const draftKey = 'streamhub-real-upload-session';
const blank: Draft = { id: '', title: '', description: '', category: 'Music', tags: '', language: 'English', audience: 'General audience', visibility: 'Private', schedule: '', updated: '' };

export default function Upload() {
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(blank);
  const [file, setFile] = useState<File | null>(null);
  const [thumb, setThumb] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [channels, setChannels] = useState<OwnedChannel[]>([]);
  const [channelId, setChannelId] = useState('');
  const [channelName, setChannelName] = useState('');
  const [channelHandle, setChannelHandle] = useState('');
  const [channelLoading, setChannelLoading] = useState(true);
  const [channelSaving, setChannelSaving] = useState(false);
  const [realSessionId, setRealSessionId] = useState('');
  const [realBusy, setRealBusy] = useState(false);
  const [realBytes, setRealBytes] = useState(0);
  const [realTotal, setRealTotal] = useState(0);
  const [realMessage, setRealMessage] = useState('');
  const [realError, setRealError] = useState('');
  const [realCanceling, setRealCanceling] = useState(false);
  const uploadAbort = useRef<AbortController | null>(null);
  const cancelRequested = useRef(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const id = new URLSearchParams(location.search).get('draft');
        const found = readDrafts().find(item => item.id === id);
        if (found) setDraft(found);
        else if (id) setError('Demo draft not found.');
      } catch { setError('Unable to read saved drafts on this device.'); }
      try { setRealSessionId(localStorage.getItem(draftKey) ?? ''); } catch { setRealError('Browser storage is unavailable; this device cannot remember a resume ID.'); }
    });
    listOwnedChannels().then(result => {
      if (!active) return;
      setChannels(result);
      setChannelId(result[0]?.id ?? '');
      setRealError('');
    }).catch(reason => {
      if (active) setRealError(reason instanceof Error ? reason.message : 'Could not connect to the authenticated upload service.');
    }).finally(() => { if (active) setChannelLoading(false); });
    return () => { active = false; };
  }, []);

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft(current => ({ ...current, [key]: value }));
    setSaved(false);
  }

  function pick(selected: File | undefined) {
    if (!selected) return;
    const problem = fileError(selected);
    if (problem) { setError(problem); setFile(null); return; }
    setError('');
    setFile(selected);
  }

  function next() {
    if (step === 0 && !file) { setError('Choose a video file to continue.'); return; }
    if (step === 1 && !draft.title.trim()) { setError('Enter a title.'); return; }
    setError('');
    setStep(current => Math.min(4, current + 1));
  }

  function saveDemoDraft() {
    if (draft.visibility === 'Scheduled' && (!draft.schedule || new Date(draft.schedule).getTime() <= Date.now())) {
      setError('Choose a future schedule time.');
      return;
    }
    try {
      const nextDraft = { ...draft, id: draft.id || crypto.randomUUID(), title: draft.title.trim(), updated: new Date().toISOString() };
      writeDraft(nextDraft);
      setDraft(nextDraft);
      setSaved(true);
      setError('');
    } catch { setError('Unable to save: browser storage is unavailable or full.'); }
  }

  async function addChannel() {
    if (!channelName.trim() || !channelHandle.trim()) { setRealError('Enter a channel name and a handle.'); return; }
    setChannelSaving(true);
    setRealError('');
    try {
      const created = await createOwnedChannel(channelName.trim(), channelHandle.trim());
      setChannels(current => [...current, created]);
      setChannelId(created.id);
      setChannelName('');
      setChannelHandle('');
    } catch (reason) { setRealError(reason instanceof Error ? reason.message : 'Could not create your channel.'); }
    finally { setChannelSaving(false); }
  }

  async function uploadToQuarantine() {
    if (!file) { setRealError('Select a video file above first.'); return; }
    const problem = fileError(file);
    if (problem) { setRealError(problem); return; }
    if (!channelId) { setRealError('Create or choose a channel for this draft.'); return; }
    if (!draft.title.trim()) { setRealError('Enter a title in the Details step.'); return; }
    setRealBusy(true);
    cancelRequested.current = false;
    uploadAbort.current = new AbortController();
    setRealError('');
    setRealMessage('');
    try {
      let sessionId = realSessionId;
      if (!sessionId) {
        const session = await createUploadSession({
          channelId,
          filename: file.name,
          size: file.size,
          contentType: file.type,
          title: draft.title.trim(),
          description: draft.description,
        });
        sessionId = session.sessionId;
        setRealSessionId(sessionId);
        localStorage.setItem(draftKey, sessionId);
      }
      setRealTotal(file.size);
      const complete = await uploadFileResumable(sessionId, file, (bytes, total) => {
        setRealBytes(bytes);
        setRealTotal(total);
      }, uploadAbort.current.signal);
      if (complete.status === 'UPLOADED_QUARANTINED') {
        setRealMessage('Upload confirmed in private quarantine — awaiting processing. This source is not playable or published.');
        localStorage.removeItem(draftKey);
        setRealSessionId('');
      } else if (complete.status === 'FAILED' || complete.status === 'CANCELLED') {
        setRealError('This upload session is ' + complete.status.toLowerCase() + '. Create a new session to try again.');
        localStorage.removeItem(draftKey);
        setRealSessionId('');
      } else {
        setRealMessage('Upload is still active. You can reselect the file and resume.');
      }
    } catch (reason) {
      if (!cancelRequested.current) setRealError(reason instanceof Error ? reason.message : 'Upload did not finish. Check the connection and resume.');
    } finally { uploadAbort.current = null; setRealBusy(false); }
  }

  async function cancelRealUpload() {
    if (!realSessionId || cancelRequested.current) return;
    cancelRequested.current = true;
    setRealCanceling(true);
    uploadAbort.current?.abort();
    if (!realBusy) setRealBusy(true);
    setRealError('');
    try {
      await cancelUploadSession(realSessionId);
      localStorage.removeItem(draftKey);
      setRealSessionId('');
      setRealBytes(0);
      setRealMessage('Upload cancelled. The video remains a private draft record.');
    } catch (reason) { cancelRequested.current = false; setRealError(reason instanceof Error ? reason.message : 'Cancellation failed. Retry it.'); }
    finally { setRealCanceling(false); setRealBusy(false); }
  }

  const progress = realTotal > 0 ? Math.min(100, Math.round((realBytes / realTotal) * 100)) : 0;

  return <div className="sh-app sh-watch">
    <DiscoveryHeader />
    <main className="studio-wrap">
      <header className="studio-top"><div><small>STREAMHUB · CREATOR UPLOAD</small><h1>Prepare a video</h1><p>Demo drafts stay on this device. Real uploads, when configured, go to private quarantine only.</p></div><Link href="/studio">Close and open Studio</Link></header>

      <section className="studio-panel real-upload-panel" aria-labelledby="real-upload-heading">
        <h2 id="real-upload-heading">Authenticated upload to private quarantine</h2>
        <p>Real transfer requires a signed-in account and a connected StreamHub API. Files are never saved in browser storage. Quarantined sources are not playable, processed, scanned or published.</p>
        {channelLoading ? <p role="status">Checking your creator channels…</p> : channels.length > 0 ? (
          <div className="studio-form">
            <label>Channel for this draft
              <select value={channelId} onChange={event => setChannelId(event.target.value)}>
                {channels.map(channel => <option key={channel.id} value={channel.id}>{channel.name} · @{channel.handle}</option>)}
              </select>
            </label>
          </div>
        ) : !realError.includes('not configured') && !realError.includes('not connected') && (
          <div className="studio-form">
            <p>No creator channel exists on the connected account. Create one for this draft.</p>
            <label>Channel name<input maxLength={80} value={channelName} onChange={event => setChannelName(event.target.value)} /></label>
            <label>Handle<input maxLength={30} value={channelHandle} onChange={event => setChannelHandle(event.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))} placeholder="my-channel" /></label>
            <button disabled={channelSaving || channelLoading} onClick={addChannel}>{channelSaving ? 'Creating channel…' : 'Create channel'}</button>
          </div>
        )}
        {file && <p>Selected file for actual transfer: {file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB</p>}
        {realTotal > 0 && <div className="real-progress">
          <label htmlFor="real-upload-progress">Bytes transferred to private storage · {progress}%</label>
          <progress id="real-upload-progress" max={realTotal} value={Math.min(realBytes, realTotal)} />
          <span>{(realBytes / 1024 / 1024).toFixed(2)} / {(realTotal / 1024 / 1024).toFixed(2)} MB</span>
        </div>}
        <div className="studio-buttons real-upload-actions">
          <button disabled={realBusy || channelLoading || channels.length === 0} onClick={uploadToQuarantine}>
            {realBusy ? 'Transferring…' : realSessionId ? 'Resume upload' : 'Upload to private quarantine'}
          </button>
          {realSessionId && <button disabled={realCanceling} onClick={cancelRealUpload}>{realCanceling ? 'Cancelling…' : 'Cancel upload'}</button>}
        </div>
        {realMessage && <p role="status" className="studio-success">{realMessage}</p>}
        {realError && <p role="alert" className="studio-error">{realError}</p>}
        <p className="studio-note">After a reload, reselect the same file to resume. Only the server upload-session ID is remembered on this device.</p>
      </section>

      <header className="studio-top local-demo-heading"><div><small>LOCAL DEMO · NO SERVER UPLOAD</small><h2>Save a demo draft</h2><p>This separate demo path saves metadata only and never transmits a file.</p></div></header>
      <ol className="upload-steps" aria-label="Demo draft setup steps">{steps.map((name, index) => <li key={name} aria-current={index === step ? 'step' : undefined}>{index + 1}. {name}</li>)}</ol>
      <section className="studio-panel">
        <h2>{steps[step]}</h2>
        {step === 0 && <>
          <p>MP4, WebM or MOV · maximum 200 MB. Only declared file type and size are checked.</p>
          <div className="upload-drop" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); pick(event.dataTransfer.files[0]); }}>
            <label htmlFor="video-file">Choose a video file or drop it here</label>
            <input id="video-file" type="file" accept="video/mp4,video/webm,video/quicktime" onChange={event => pick(event.target.files?.[0])} />
          </div>
          {file && <p>{file.name} · {file.type} · {(file.size / 1024 / 1024).toFixed(2)} MB <button onClick={() => setFile(null)}>Remove</button></p>}
          <p>Files are not stored in a demo draft. Reselect after a reload.</p>
        </>}
        {step === 1 && <div className="studio-form">
          <label>Title *<input maxLength={100} value={draft.title} onChange={event => update('title', event.target.value)} /></label>
          <label>Description<textarea maxLength={5000} value={draft.description} onChange={event => update('description', event.target.value)} /></label>
          <label>Category<select value={draft.category} onChange={event => update('category', event.target.value)}>{['Music', 'Gaming', 'News', 'Learning', 'Travel', 'Other'].map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Tags<input value={draft.tags} maxLength={300} onChange={event => update('tags', event.target.value)} placeholder="Separate with commas" /></label>
          <label>Language<select value={draft.language} onChange={event => update('language', event.target.value)}><option>English</option><option>Hindi</option><option>Other</option></select></label>
          <label>Audience<select value={draft.audience} onChange={event => update('audience', event.target.value)}><option>General audience</option><option>Age restricted</option></select></label>
          <label>Custom thumbnail (JPEG/PNG, max 5 MB)<input type="file" accept="image/jpeg,image/png" onChange={event => {
            const selected = event.target.files?.[0];
            if (selected && (!['image/jpeg', 'image/png'].includes(selected.type) || selected.size > 5 * 1024 * 1024 || !selected.size)) {
              setThumb(null); setError('Choose a non-empty JPEG or PNG under 5 MB.');
            } else { setThumb(selected || null); setError(''); }
          }} /></label>
          {thumb && <p>{thumb.name} selected locally; not uploaded or saved.</p>}
        </div>}
        {step === 2 && <p>Captions, end screens and related elements are coming soon. No video elements are added to a server.</p>}
        {step === 3 && <p>No copyright, malware or content checks are run in this demo.</p>}
        {step === 4 && <div className="studio-form">
          <label>Visibility<select value={draft.visibility} onChange={event => update('visibility', event.target.value)}>{['Private', 'Unlisted', 'Public', 'Scheduled'].map(value => <option key={value}>{value}</option>)}</select></label>
          {draft.visibility === 'Scheduled' && <label>Desired date and time<input type="datetime-local" value={draft.schedule} onChange={event => update('schedule', event.target.value)} /></label>}
          <p>These choices are metadata only; no publishing or scheduled job is created.</p>
          <button onClick={saveDemoDraft}>Save demo draft</button>
          {saved && <p role="status">Demo metadata saved on this device. Video and thumbnail were not saved or uploaded. <Link href="/studio">View Studio</Link></p>}
        </div>}
        {error && <p role="alert" className="studio-error">{error}</p>}
        <div className="studio-buttons">
          <button disabled={step === 0} onClick={() => { setStep(current => current - 1); setError(''); }}>Back</button>
          {step < 4 && <button onClick={next}>Next</button>}
        </div>
      </section>
    </main>
  </div>;
}
