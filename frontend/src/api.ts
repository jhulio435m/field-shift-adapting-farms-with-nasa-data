import { translatePayload } from './localization';
import { translateApiError } from './i18n';
import type {
  BotConfig,
  DemoRegion,
  FarmerProfile,
  Language,
  Parcel,
  ProjectionResponse,
  RotationCompareResponse,
} from './types';

/** Fired when the server stops accepting the session cookie; the app returns to the login screen. */
export const SESSION_EXPIRED = 'yacha:session-expired';

async function requestJson<T>(
  method: 'POST' | 'PUT' | 'DELETE',
  path: string,
  body: unknown,
  language: Language,
  csrfToken?: string,
): Promise<T> {
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/v1/auth/')) window.dispatchEvent(new Event(SESSION_EXPIRED));
    const detail = typeof data.detail === 'string' ? data.detail : `HTTP ${response.status}`;
    throw new Error(translateApiError(detail, language));
  }
  return translatePayload(data as T, language);
}

export function startDemoOnboarding(
  payload: Partial<{ seed_parcels: boolean; region: DemoRegion }>,
  csrfToken: string,
  language: Language,
) {
  return requestJson<{ status: string; demo_mode: boolean; region?: DemoRegion; focus_parcel?: string }>(
    'POST',
    '/v1/onboarding/demo',
    payload,
    language,
    csrfToken,
  );
}

export async function fetchAuthProviders(): Promise<{ password: boolean; google: boolean }> {
  const response = await fetch('/v1/auth/providers', { credentials: 'same-origin' });
  if (!response.ok) return { password: true, google: false };
  return (await response.json()) as { password: boolean; google: boolean };
}

export function registerAccount(payload: { name: string; email: string; password: string; accept_privacy: boolean }, language: Language) {
  return requestJson<{ status: string; csrf: string }>('POST', '/v1/auth/register', { ...payload, language }, language);
}

export function loginAccount(payload: { email: string; password: string }, language: Language) {
  return requestJson<{ status: string; csrf: string }>('POST', '/v1/auth/login', payload, language);
}

export function requestPasswordReset(email: string, language: Language) {
  return requestJson<{ status: string }>('POST', '/v1/auth/password/forgot', { email }, language);
}

export function resetPassword(token: string, password: string, language: Language) {
  return requestJson<{ status: string; csrf: string }>('POST', '/v1/auth/password/reset', { token, password }, language);
}

export function updateAccountName(name: string, csrfToken: string, language: Language) {
  return requestJson<{ name: string }>('PUT', '/v1/account', { name }, language, csrfToken);
}

export function changePassword(payload: { current?: string; new: string }, csrfToken: string, language: Language) {
  return requestJson<{ status: string }>('POST', '/v1/account/password', payload, language, csrfToken);
}

export function deleteAccount(email: string, csrfToken: string, language: Language) {
  return requestJson<{ status: string }>('DELETE', '/v1/account', { email }, language, csrfToken);
}

export function logoutSession(language: Language) {
  return requestJson<{ status: string }>('POST', '/v1/auth/logout', {}, language);
}

export async function fetchProfile(): Promise<FarmerProfile | null> {
  const response = await fetch('/v1/me', { credentials: 'same-origin' });
  if (!response.ok) return null;
  return (await response.json()) as FarmerProfile;
}

export function updateBotConfig(
  payload: BotConfig,
  csrfToken: string,
  language: Language,
) {
  return requestJson<BotConfig>('PUT', '/v1/bot/config', payload, language, csrfToken);
}

export async function fetchKusiSource(parcelId?: string | null): Promise<Record<string, unknown>> {
  const query = parcelId ? `?parcel_id=${encodeURIComponent(parcelId)}` : '';
  const response = await fetch(`/v1/bot/kusi-source${query}`, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as Record<string, unknown>;
}

export function kusiChat(
  payload: {
    message: string;
    language: Language;
    audience: 'farmer' | 'agronomist';
    context: Record<string, unknown>;
    history: { sender: 'farmer' | 'bot'; text: string }[];
  },
  csrfToken: string,
  language: Language,
) {
  return requestJson<{ reply: string; model: string }>('POST', '/v1/kusi/chat', payload, language, csrfToken);
}

/** Upload a recorded voice note; the server returns its transcript (YachaBot replies in text only). */
export async function transcribeVoice(audio: Blob, csrfToken: string, language: Language): Promise<string> {
  const response = await fetch(`/v1/kusi/transcribe?language=${language}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': audio.type || 'audio/webm', 'X-CSRF-Token': csrfToken },
    body: audio,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = typeof data.detail === 'string' ? data.detail : `HTTP ${response.status}`;
    throw new Error(translateApiError(detail, language));
  }
  return String(data.text ?? '');
}

export function createParcel(
  payload: Omit<Parcel, 'id'>,
  csrfToken: string,
  language: Language,
) {
  return requestJson<Parcel>('POST', '/v1/parcels', payload, language, csrfToken);
}

export function updateParcel(
  parcelId: string,
  payload: Omit<Parcel, 'id'>,
  csrfToken: string,
  language: Language,
) {
  return requestJson<Parcel>('PUT', `/v1/parcels/${parcelId}`, payload, language, csrfToken);
}

export function deleteParcel(
  parcelId: string,
  csrfToken: string,
  language: Language,
) {
  return requestJson<{ status: string; id: string }>(
    'DELETE',
    `/v1/parcels/${parcelId}`,
    undefined,
    language,
    csrfToken,
  );
}

export function analyzeParcel(
  parcelId: string,
  payload: { rain_delta_pct: number; temp_delta_c: number; language: Language },
  csrfToken: string,
) {
  return requestJson<RotationCompareResponse>(
    'POST',
    `/v1/parcels/${parcelId}/analyze`,
    payload,
    payload.language,
    csrfToken,
  );
}

/** Mid-century projection for a registered parcel; `status: 'pending'` while NASA data are extracted. */
export async function fetchProjection(parcelId: string, language: Language): Promise<ProjectionResponse> {
  const response = await fetch(`/v1/parcels/${encodeURIComponent(parcelId)}/projection?language=${language}`, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as ProjectionResponse;
}
