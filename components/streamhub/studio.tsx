'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { DiscoveryHeader } from './discovery-shared';
import { deleteDraft, readDrafts, type Draft } from '../../lib/streamhub/drafts';
import { listServerDrafts, updateServerDraft, type ServerDraft } from '../../lib/streamhub/upload-api';
import { videos } from '../../lib/streamhub/data';

type Section = 'Dashboard' | 'Content' | 'Analytics' | 'Comments' | 'Settings';
const sections: Section[] = ['Dashboard', 'Content', 'Analytics', 'Comments', 'Settings'];

export default function Studio() {
  const [section, setSection] = useState<Section>('Dashboard');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [serverDrafts, setServerDrafts] = useState<ServerDraft[]>([]);
  const [serverError, setServerError] = useState('');
  const [serverLoading, setServerLoading] = useState(true);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [comments, setComments] = useState<string[]>([]);
  const [editing, setEditing] = useState<ServerDraft | null>(null);
  const [notice, setNotice] = useState('');

  async function loadServerDrafts() {
    setServerLoading(true);
    try {
      setServerDrafts(await listServerDrafts());
      setServerError('');
    } catch (reason) {
      setServerDrafts([]);
      setServerError(reason instanceof Error ? reason.message : 'Authenticated StreamHub drafts are unavailable.');
    } finally { setServerLoading(false); }
  }

  useEffect(() => {
    let live = true;
    queueMicrotask(() => {
      if (!live) return;
      try {
        setDrafts(readDrafts());
        const data = JSON.parse(localStorage.getItem('streamhub-watch-demo') || '{}');
        const values = Object.values(data.comments || {});
        setComments(values.flatMap(value => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []));
      } catch { setError('Unable to read demo data from this device.'); }
    });
    queueMicrotask(() => { if (live) void loadServerDrafts(); });
    return () => { live = false; };
  }, []);

  function remove(id: string) {
    try { deleteDraft(id); setDrafts(readDrafts()); setPending(null); }
    catch { setError('Unable to delete this demo draft on this device.'); }
  }

  async function saveServerDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setNotice('');
    try {
      await updateServerDraft(editing.id, editing.title.trim(), editing.description);
      setEditing(null);
      setNotice('Database draft metadata saved. The video remains private and unpublished.');
      await loadServerDrafts();
    } catch (reason) { setServerError(reason instanceof Error ? reason.message : 'Could not save draft metadata.'); }
  }

  return <div className="sh-app sh-watch">
    <DiscoveryHeader />
    <main className="studio-wrap">
      <header className="studio-top"><div><small>STREAMHUB · CREATOR STUDIO</small><h1>Creator Studio</h1><p>Database drafts require a signed-in StreamHub account and connected API. Fictional analytics are shown separately.</p></div><Link href="/upload">Prepare a video</Link></header>
      <nav className="studio-nav" aria-label="Studio sections">{sections.map(item => <button key={item} aria-current={section === item ? 'page' : undefined} onClick={() => setSection(item)}>{item}</button>)}</nav>
      {error && <p role="alert" className="studio-error">{error}</p>}
      {notice && <p role="status" className="studio-success">{notice}</p>}
      {(section === 'Dashboard' || section === 'Analytics') && <>
        <h2>{section}</h2><p>Fictional example numbers — not measured from real users.</p>
        <div className="studio-cards">{[['Views', '12,400'], ['Watch time', '182 hours'], ['Subscribers', '320']].map(([name, value]) => <div className="studio-panel" key={name}><small>{name} · fictional</small><strong>{value}</strong></div>)}</div>
        <section className="studio-panel"><h2>Example activity</h2><p>Illustrative fictional values, not real analytics.</p><svg viewBox="0 0 600 140" role="img" aria-label="Illustrative example activity chart" preserveAspectRatio="none"><path d="M0 120 L100 95 L200 110 L300 65 L400 80 L500 35 L600 45" fill="none" stroke="#ef3444" strokeWidth="4" /></svg></section>
        {section === 'Dashboard' && <section className="studio-panel"><h2>Recent content</h2><p>{serverDrafts.length} private database drafts · no published content from this upload flow</p><button onClick={() => setSection('Content')}>View content</button><p>{drafts.length} separate local demo drafts · {comments.length} local comments on this device</p></section>}
      </>}
      {section === 'Content' && <>
        <section className="studio-panel" aria-labelledby="server-drafts-title"><h2 id="server-drafts-title">Your private database drafts</h2><p>Only drafts owned by your authenticated account are returned. Uploaded quarantine objects are not playable or published.</p>
          {serverLoading ? <p role="status">Loading account drafts…</p> : serverError ? <div><p role="alert" className="studio-error">{serverError}</p><button onClick={() => void loadServerDrafts()}>Retry connection</button></div> : serverDrafts.length === 0 ? <p>No database drafts for this account yet.</p> : <div className="studio-list">{serverDrafts.map(item => <article key={item.id}><div className="draft-thumb" aria-hidden="true">PRIVATE</div><div><strong>{item.title}</strong><p>{item.status} · {item.visibility} · updated {new Date(item.updatedAt).toLocaleDateString()}</p><p>{item.upload ? `${item.upload.status} · ${Math.ceil(item.upload.expectedSize / 1024 / 1024)} MB` : 'Metadata-only draft'}</p><button onClick={() => setEditing(item)}>Edit metadata</button></div></article>)}</div>}
        </section>
        {editing && <form className="studio-panel studio-form" onSubmit={event => void saveServerDraft(event)} aria-label="Edit database draft"><h2>Edit private draft</h2><label>Title<input required maxLength={100} value={editing.title} onChange={event => setEditing({ ...editing, title: event.target.value })} /></label><label>Description<textarea maxLength={5000} value={editing.description} onChange={event => setEditing({ ...editing, description: event.target.value })} /></label><p>Saving changes metadata only. It does not publish or process the video.</p><div className="studio-buttons"><button type="submit">Save metadata</button><button type="button" onClick={() => setEditing(null)}>Cancel</button></div></form>}
        <section className="studio-panel"><h2>Local demo drafts</h2><p>Kept separately on this device; metadata only. Files and thumbnails are not persisted, and these drafts are not published.</p>{drafts.length === 0 ? <p>No local demo drafts yet. <Link href="/upload">Create one</Link></p> : <div className="studio-list">{drafts.map(draft => <article key={draft.id}><div className="draft-thumb" aria-hidden="true">DEMO</div><div><strong>{draft.title}</strong><p>{draft.visibility} · edited {new Date(draft.updated).toLocaleDateString()} · views and comments unavailable</p><Link href={`/upload?draft=${encodeURIComponent(draft.id)}`}>Edit metadata</Link> <button onClick={() => setPending(draft.id)}>Delete</button>{pending === draft.id && <div role="group" aria-label={`Confirm delete ${draft.title}`}><p>Delete this local demo draft?</p><button onClick={() => remove(draft.id)}>Confirm delete</button><button onClick={() => setPending(null)}>Cancel</button></div>}</div></article>)}</div>}</section>
        <section className="studio-panel"><h2>Fictional reference videos</h2><p>These catalog examples are not your published content.</p>{videos.slice(0, 3).map(video => <p key={video.id}>{video.title} · {video.views} fictional demo views · {video.uploaded}</p>)}</section>
      </>}
      {section === 'Comments' && <section className="studio-panel"><h2>Local demo comments</h2><p>These comments exist only on this device. Server moderation is not available in this phase.</p>{comments.length ? comments.map((comment, index) => <p key={`${index}-${comment}`}>{comment}</p>) : <p>No local demo comments yet.</p>}</section>}
      {section === 'Settings' && <section className="studio-panel"><h2>Studio settings</h2><p>Account and channel settings are not connected here. No server settings are saved.</p></section>}
    </main>
  </div>;
}
