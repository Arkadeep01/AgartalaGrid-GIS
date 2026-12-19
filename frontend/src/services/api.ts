import type {
  ApiBoundary,
  ApiFeature,
  ApiH3Block,
} from '../types/gis';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

function baseUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchJson<T>(path: string, init?: RequestInit, timeoutMs = 20000): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(baseUrl(path), {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      ...init,
    });

    clearTimeout(timeout);

    if (!res.ok) {
      throw new ApiError(res.status, `API ${res.status} for ${path}`);
    }

    return (await res.json()) as T;
  } catch (err) {
    clearTimeout(timeout);
    if (err instanceof ApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError(0, 'Request timed out');
    }
    throw new ApiError(0, err instanceof Error ? err.message : 'Unknown error');
  }
}

async function fetchJsonWithRetry<T>(path: string, attempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fetchJson<T>(path);
    } catch (err) {
      lastErr = err;
      if (i < attempts - 1) await sleep(1500 * (i + 1));
    }
  }
  throw lastErr;
}

export async function fetchBoundary(): Promise<ApiBoundary> {
  // Cache-bust the boundary request so a freshly regenerated parquet
  // (new boundary polygon) is not served stale from the browser/HTTP cache.
  return fetchJsonWithRetry<ApiBoundary>(`/api/boundary?t=${Date.now()}`);
}

export async function fetchAmenities(category?: string): Promise<ApiFeature[]> {
  const qs = category ? `?category=${encodeURIComponent(category)}` : '';
  const fc = await fetchJsonWithRetry<ApiBoundary>(`/api/amenities${qs}`);
  return fc.features;
}

export async function fetchH3Blocks(): Promise<ApiH3Block[]> {
  return fetchJsonWithRetry<ApiH3Block[]>('/api/h3_blocks');
}

export async function pingLive(): Promise<{ status: string }> {
  return fetchJson<{ status: string }>('/live', undefined, 10000);
}

export async function pingHealth(): Promise<{ status: string }> {
  return fetchJsonWithRetry<{ status: string }>('/health');
}
