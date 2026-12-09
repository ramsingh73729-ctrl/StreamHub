export type AccountUser = { id: string; email: string; displayName: string; role: string };
export type AccountSession = { accessToken: string; user: AccountUser };
type Action = 'register' | 'login' | 'refresh' | 'logout' | 'logout-all' | 'forgot-password';
import { setStreamHubAccessToken } from './streamhub/upload-api';

export async function accountRequest(action: Action, body?: Record<string, string>, accessToken?: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`/api/v1/auth/${action}`, {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
      body: JSON.stringify(body ?? {}),
    });
  } catch { throw new Error('Account service tak pahunch nahi hui. Connection check karo.'); }
  if (!response.ok) {
    if (response.status === 503) throw new Error('StreamHub account service abhi configure nahi hai.');
    if (response.status === 401) throw new Error('Login nahi hua. Email verify karo aur details check karo.');
    if (response.status === 429) throw new Error('Bahut requests hui hain. Thodi der baad koshish karo.');
    throw new Error('Request poori nahi hui. Thodi der baad koshish karo.');
  }
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('Account service abhi connect nahi hai.');
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object' || !('data' in payload)) throw new Error('Account service se galat response mila.');
  if (action === 'logout' || action === 'logout-all') setStreamHubAccessToken(null);
  return payload.data;
}

export function parseSession(value: unknown): AccountSession {
  if (!value || typeof value !== 'object' || !('accessToken' in value) || typeof value.accessToken !== 'string' || !('user' in value) || !value.user || typeof value.user !== 'object') throw new Error('Account session nahi mila.');
  const user = value.user as Record<string, unknown>;
  if (typeof user.id !== 'string' || typeof user.email !== 'string' || typeof user.displayName !== 'string' || typeof user.role !== 'string') throw new Error('Account session nahi mila.');
  setStreamHubAccessToken(value.accessToken);
  return { accessToken: value.accessToken, user: { id: user.id, email: user.email, displayName: user.displayName, role: user.role } };
}
