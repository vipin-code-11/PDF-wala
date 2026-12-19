export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
}

// Keep session bearer token strictly in JavaScript memory (never in localStorage or sessionStorage).
let memoryToken: string | null = null;
let memoryUser: AppUser | null = null;

export function hasSession(): boolean {
  return Boolean(memoryToken && memoryUser);
}

export function getSessionUser(): AppUser | null {
  return memoryUser;
}

export function clearSession(): void {
  memoryToken = null;
  memoryUser = null;
}

export async function appFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (!memoryToken) {
    throw new Error('Please sign in first.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${memoryToken}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(input, { ...init, headers });
  if (response.status === 401) {
    clearSession();
  }
  return response;
}

export async function registerInApp(params: {
  displayName: string;
  email: string;
  password: string;
}): Promise<AppUser> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: AppUser;
    error?: string;
  };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Unable to create account.');
  }
  memoryToken = data.token;
  memoryUser = data.user;
  return data.user;
}

export async function loginInApp(params: {
  email: string;
  password: string;
}): Promise<AppUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: AppUser;
    error?: string;
  };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Invalid email or password.');
  }
  memoryToken = data.token;
  memoryUser = data.user;
  return data.user;
}
