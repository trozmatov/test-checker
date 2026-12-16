const DEFAULT_TIMEOUT_MS = 12000;

export class ApiError extends Error {
  constructor(status, message, { isNetwork = false } = {}) {
    super(message);
    this.status = status;
    this.isNetwork = isNetwork;
  }
}

async function request(path, { method = 'GET', body, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`/api${path}`, {
      method,
      cache: 'no-store',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') || '';
    const payload = contentType.includes('application/json') ? await res.json() : null;

    if (!res.ok) {
      throw new ApiError(
        res.status,
        payload?.error || `Server xatosi (${res.status})`,
        { isNetwork: false }
      );
    }

    return payload;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(0, 'Server bilan aloqa o‘rnatilmadi.', { isNetwork: true });
  } finally {
    clearTimeout(timer);
  }
}

export function checkHealth() {
  return request('/health');
}

export function fetchBootstrap() {
  return request('/bootstrap');
}

export function apiCreateTest(payload) {
  return request('/tests', { method: 'POST', body: payload });
}

export function apiUpdateTest(id, payload) {
  return request(`/tests/${encodeURIComponent(id)}`, { method: 'PUT', body: payload });
}

export function apiDeleteTest(id) {
  return request(`/tests/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function apiCreateStudent(payload) {
  return request('/students', { method: 'POST', body: payload });
}

export function apiUpdateStudent(id, payload) {
  return request(`/students/${encodeURIComponent(id)}`, { method: 'PUT', body: payload });
}

export function apiDeleteStudent(id) {
  return request(`/students/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function apiCreateResult(payload) {
  return request('/results', { method: 'POST', body: payload });
}

export function apiDeleteResult(id) {
  return request(`/results/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function apiSyncBatch(payload) {
  return request('/sync/batch', { method: 'POST', body: payload, timeoutMs: 8000 });
}
