export type OwnedChannel = { id: string; name: string; handle: string };
export type UploadStatus = 'UPLOADING' | 'UPLOADED_QUARANTINED' | 'FAILED' | 'CANCELLED';
export type UploadSession = {
  sessionId: string;
  videoId: string;
  status: UploadStatus;
  partSize: number;
  partCount: number;
  expectedSize?: number;
  declaredContentType?: string;
  expiresAt: string;
  parts?: Array<{ partNumber: number; etag: string; size: number }>;
  fingerprints?: Array<{ partNumber: number; sha256: string }>;
};
export type ServerDraft = {
  id: string; title: string; description: string; status: string; visibility: string;
  createdAt: string; updatedAt: string;
  upload: null | { id: string; status: UploadStatus; expectedSize: number; declaredContentType: string;
    expiresAt: string; completedAt: string | null; failureCode: string | null };
};

let accessToken: string | null = null;
export function setStreamHubAccessToken(token: string | null): void { accessToken = token; }

type ApiEnvelope<T> = { data: T };
async function readPayload<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const contentType = response.headers.get('content-type') ?? '';
    let message = 'Upload service returned HTTP ' + response.status + '.';
    if (contentType.includes('application/json')) {
      try {
        const payload = await response.json() as { error?: { message?: string } };
        message = payload.error?.message || message;
      } catch { /* report the HTTP status when the body is malformed */ }
    }
    throw new Error(message);
  }
  const payload = await response.json() as ApiEnvelope<T>;
  if (!payload || typeof payload !== 'object' || !('data' in payload)) throw new Error('Upload service returned an invalid response.');
  return payload.data;
}

async function refreshAccessToken(): Promise<string> {
  const response = await fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'same-origin' });
  const payload = await readPayload<{ accessToken: string }>(response);
  if (typeof payload.accessToken !== 'string' || payload.accessToken.length < 20) throw new Error('Sign in to your StreamHub creator account first.');
  accessToken = payload.accessToken;
  return accessToken;
}

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const send = (token: string | null) => fetch('/api/v1/uploads/' + path, {
    method,
    credentials: 'same-origin',
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  let response = await send(accessToken);
  if (response.status === 401) {
    const token = await refreshAccessToken();
    response = await send(token);
  }
  return readPayload<T>(response);
}

export function listOwnedChannels(): Promise<OwnedChannel[]> { return api('channels'); }
export function createOwnedChannel(name: string, handle: string): Promise<OwnedChannel> {
  return api('channels', 'POST', { name, handle });
}
export function listServerDrafts(): Promise<ServerDraft[]> { return api('drafts'); }
export function updateServerDraft(id: string, title: string, description: string): Promise<unknown> {
  return api('drafts/' + encodeURIComponent(id), 'PATCH', { title, description });
}
export function createUploadSession(input: {
  channelId: string; filename: string; size: number; contentType: string; title: string; description: string;
}): Promise<UploadSession> {
  return api('sessions', 'POST', input);
}
export function getUploadSession(id: string): Promise<UploadSession> {
  return api('sessions/' + encodeURIComponent(id));
}
export function cancelUploadSession(id: string): Promise<UploadSession> {
  return api('sessions/' + encodeURIComponent(id), 'DELETE');
}

async function signPart(sessionId: string, partNumber: number, sha256: string): Promise<{ url: string; checksumSha256: string }> {
  const result = await api<{ url: string; checksumSha256: string }>(
    'sessions/' + encodeURIComponent(sessionId) + '/parts', 'POST', { partNumber, sha256 },
  );
  return result;
}

function putPart(url: string, chunk: Blob, checksumSha256: string, onProgress: (loaded: number) => void, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const cleanup = () => signal?.removeEventListener('abort', abort);
    if (signal?.aborted) { reject(new DOMException('Upload cancelled.', 'AbortError')); return; }
    signal?.addEventListener('abort', abort, { once: true });
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', chunk.type || 'application/octet-stream');
    xhr.setRequestHeader('x-amz-checksum-sha256', checksumSha256);
    xhr.upload.onprogress = event => { if (event.lengthComputable) onProgress(event.loaded); };
    xhr.onload = () => {
      cleanup();
      if (xhr.status < 200 || xhr.status >= 300) return reject(new Error('Storage rejected a part (HTTP ' + xhr.status + '). Resume to request a fresh short-lived URL.'));
      const etag = xhr.getResponseHeader('ETag');
      if (!etag) return reject(new Error('Storage did not expose the part ETag. Check bucket CORS ExposeHeaders.'));
      resolve(etag);
    };
    xhr.onerror = () => { cleanup(); reject(new Error('Network interrupted during part upload. Reselect the file and resume.')); };
    xhr.onabort = () => { cleanup(); reject(new DOMException('Upload cancelled.', 'AbortError')); };
    xhr.send(chunk);
  });
}

async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function uploadFileResumable(sessionId: string, file: File, onProgress: (bytes: number, total: number) => void, signal?: AbortSignal): Promise<UploadSession> {
  const status = await getUploadSession(sessionId);
  if (status.status !== 'UPLOADING') return status;
  if (status.expectedSize !== file.size || (status.declaredContentType && status.declaredContentType !== file.type)) {
    throw new Error('Reselect the same file used to create this upload; file size or media type differs.');
  }
  const completed = new Map((status.parts ?? []).map(part => [part.partNumber, part]));
  const fingerprints = new Map((status.fingerprints ?? []).map(part => [part.partNumber, part.sha256]));
  const parts: Array<{ partNumber: number; etag: string }> = [];
  let committed = [...completed.values()].reduce((sum, part) => sum + part.size, 0);
  onProgress(committed, file.size);
  for (let partNumber = 1; partNumber <= status.partCount; partNumber++) {
    if (signal?.aborted) throw new DOMException('Upload cancelled.', 'AbortError');
    const existing = completed.get(partNumber);
    const start = (partNumber - 1) * status.partSize;
    const end = Math.min(start + status.partSize, file.size);
    const chunk = file.slice(start, end, file.type);
    const checksum = await sha256Hex(chunk);
    if (existing) {
      if (fingerprints.get(partNumber) !== checksum) {
        throw new Error('This upload contains a part from a different file. Choose the original file to resume safely.');
      }
      parts.push({ partNumber, etag: existing.etag });
      continue;
    }
    const signedPart = await signPart(sessionId, partNumber, checksum);
    let etag: string;
    try {
      etag = await putPart(signedPart.url, chunk, signedPart.checksumSha256, loaded => onProgress(committed + loaded, file.size), signal);
    } catch (error) {
      if (signal?.aborted) throw error;
      // Reconcile in case storage accepted the part but its response was lost.
      const reconciled = await getUploadSession(sessionId);
      const received = reconciled.parts?.find(part => part.partNumber === partNumber);
      const receivedFingerprint = reconciled.fingerprints?.find(part => part.partNumber === partNumber);
      if (!received || received.size !== chunk.size || receivedFingerprint?.sha256 !== checksum) throw error;
      etag = received.etag;
    }
    parts.push({ partNumber, etag });
    committed += chunk.size;
    onProgress(committed, file.size);
  }
  return api('sessions/' + encodeURIComponent(sessionId) + '/complete', 'POST', { parts });
}
