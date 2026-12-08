/** Read email action tokens from the URL fragment, which is not sent to servers. */
export function tokenFromFragment(fragment: string): string | null {
  const token = new URLSearchParams(fragment.replace(/^#/, '')).get('token');
  return token && token.length >= 32 && token.length <= 256 ? token : null;
}

export async function submitEmailAction(
  action: 'verify-email' | 'reset-password',
  body: { token: string; password?: string },
): Promise<void> {
  const response = await fetch(`/api/v1/auth/${action}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    if (response.status === 400) throw new Error('Link invalid hai ya expire ho gaya hai. Naya link mangao.');
    if (response.status === 429) throw new Error('Bahut requests hui hain. Thodi der baad phir koshish karo.');
    throw new Error('Abhi request poori nahi hui. Thodi der baad koshish karo.');
  }
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Account service abhi connect nahi hai.');
  }
  const result: unknown = await response.json();
  if (!result || typeof result !== 'object' || !('data' in result)) {
    throw new Error('Account service se galat response mila.');
  }
}
