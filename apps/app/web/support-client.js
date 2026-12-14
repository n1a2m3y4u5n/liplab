// 공용 문의 API 클라이언트 (auth-client와 같은 쿠키·CSRF 규칙 사용)
import authClient, { AuthApiError } from './auth-client.js';

const API_BASE = '/api/v1';

export const SUPPORT_CATEGORIES = [
  { id: 'usage', label: '사용법', icon: 'question' },
  { id: 'bug', label: '오류 신고', icon: 'warning' },
  { id: 'billing', label: '결제', icon: 'bank' },
  { id: 'account', label: '계정', icon: 'user' },
  { id: 'suggestion', label: '제안', icon: 'chat' },
  { id: 'other', label: '기타', icon: 'file' },
];

/** 문의 폼에 보이는 종류. '제안'은 답이 필요 없는 의견이라 피드백(의견 보내기)으로 옮겼다. 서버의 suggestion 은 옛 문의를 위해 그대로 둔다 */
export const ASK_CATEGORIES = SUPPORT_CATEGORIES.filter((c) => c.id !== 'suggestion');

export const CATEGORY_LABEL = Object.fromEntries(SUPPORT_CATEGORIES.map((c) => [c.id, c.label]));

export const STATUS_LABEL = {
  open: '접수',
  in_progress: '확인 중',
  answered: '답변 완료',
};

async function csrfHeader() {
  const snap = authClient.getCachedSession();
  if (snap.authenticated && !snap.csrfToken) {
    await authClient.getSession({ force: true });
  }
  const latest = authClient.getCachedSession();
  return latest.csrfToken ? { 'X-CSRF-Token': latest.csrfToken } : {};
}

export async function reqJson(path, { method = 'GET', body } = {}) {
  const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (isWrite) Object.assign(headers, await csrfHeader());

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new AuthApiError({ status: 0, code: 'SERVER_UNAVAILABLE', detail: '지금은 문의를 처리할 수 없어요. 잠시 뒤에 다시 해 주세요.', serverDown: true });
  }
  const ctype = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = ctype.includes('application/json') || ctype.includes('application/problem+json');
  if (res.status >= 502 || (res.status === 500 && !isJson)) {
    throw new AuthApiError({ status: res.status, code: 'SERVER_UNAVAILABLE', detail: '지금은 문의를 처리할 수 없어요. 잠시 뒤에 다시 해 주세요.', serverDown: true });
  }
  const data = isJson ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    throw new AuthApiError({
      status: res.status,
      code: data?.code || 'BAD_REQUEST',
      detail: data?.detail || '',
      extra: data || {},
    });
  }
  return data;
}

function inferImageMime(file) {
  if (file.type && /^image\/(png|jpeg|webp)$/i.test(file.type)) return file.type.toLowerCase();
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.webp')) return 'image/webp';
  return 'image/png';
}

export async function uploadAttachment(file) {
  const headers = {
    Accept: 'application/json',
    'Content-Type': inferImageMime(file),
    ...(await csrfHeader()),
  };
  let res;
  try {
    res = await fetch(`${API_BASE}/support/attachments?filename=${encodeURIComponent(file.name || 'image.png')}`, {
      method: 'POST',
      headers,
      body: file,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new AuthApiError({ status: 0, code: 'SERVER_UNAVAILABLE', detail: '그림을 올리지 못했어요. 잠시 뒤에 다시 해 주세요.', serverDown: true });
  }
  const ctype = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = ctype.includes('application/json') || ctype.includes('application/problem+json');
  const data = isJson ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    throw new AuthApiError({
      status: res.status,
      code: data?.code || 'INVALID_IMAGE',
      detail: data?.detail || 'PNG·JPG·WebP 그림 파일(5MB 이하)만 올릴 수 있어요.',
    });
  }
  return data;
}

export async function createTicket(payload) {
  return reqJson('/support/tickets', { method: 'POST', body: payload });
}

export async function listTickets() {
  return reqJson('/support/tickets', { method: 'GET' });
}

export async function getTicket(ticketId) {
  return reqJson(`/support/tickets/${encodeURIComponent(ticketId)}`, { method: 'GET' });
}

export async function addTicketMessage(ticketId, body) {
  return reqJson(`/support/tickets/${encodeURIComponent(ticketId)}/messages`, {
    method: 'POST',
    body: { body },
  });
}

export async function lookupTicket(ticketNo, token) {
  return reqJson('/support/lookup', { method: 'POST', body: { ticketNo, token } });
}

export async function addLookupMessage(ticketNo, token, body) {
  return reqJson('/support/lookup/messages', { method: 'POST', body: { ticketNo, token, body } });
}

export function attachmentUrl(ticketId, attachmentId) {
  return `${API_BASE}/support/tickets/${encodeURIComponent(ticketId)}/attachments/${encodeURIComponent(attachmentId)}`;
}

export async function fetchLookupAttachmentBlob(attachmentId, ticketNo, token) {
  const res = await fetch(`${API_BASE}/support/lookup/attachments/${encodeURIComponent(attachmentId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticketNo, token }),
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!res.ok) throw new AuthApiError({ status: res.status, code: 'NOT_FOUND' });
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function saveLastCreated(ticket, { authenticated = false } = {}) {
  try {
    const safe = authenticated ? { ...ticket, lookupToken: undefined } : ticket;
    sessionStorage.setItem('liplab.lastTicket', JSON.stringify(safe));
  } catch { /* ignore */ }
}

export function clearLastCreated() {
  try {
    sessionStorage.removeItem('liplab.lastTicket');
  } catch { /* ignore */ }
}

export function readLastCreated() {
  try {
    const raw = sessionStorage.getItem('liplab.lastTicket');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
