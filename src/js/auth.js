// حساب کاربری: توکن دسترسی JWT فقط در حافظهٔ صفحه است؛ رفرش‌توکن در کوکی HttpOnly
// سمت سرور نگه داشته می‌شود و جاوااسکریپت به آن دسترسی ندارد.
import { backendUrl } from './config.js';

export const PROFILE_MEMES = [
  'hide-the-pain-harold', 'leonardo-dicaprio-cheers', 'megamind-no-bitches',
  'monkey-puppet', 'mocking-spongebob', 'this-is-fine',
  'gus-fring-we-are-not-the-same',
  'charlie-conspiracy-always-sunny-in-philidelphia',
  'ancient-aliens', 'grandma-finds-the-internet',
];

let accessToken = null;
let expiresAt = 0;
export let currentUser = null;

export function isLoggedIn() { return !!currentUser; }
export function token() { return accessToken; }

function applyAuth(data) {
  accessToken = data.accessToken;
  expiresAt = Date.now() + data.expiresInSeconds * 1000;
  currentUser = data.user;
  return currentUser;
}

export function clearAuth() {
  accessToken = null;
  expiresAt = 0;
  currentUser = null;
}

async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(backendUrl() + path, {
    credentials: 'include',
    ...options,
    headers: {
      ...(options.body && typeof options.body === 'string'
        ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: 'Bearer ' + accessToken } : {}),
      ...(options.headers || {}),
      },
    });
  } catch (e) {
    throw new Error('به سرور وصل نشدیم. اینترنتت رو چک کن و دوباره بزن.');
  }
  let data = null;
  try { data = await res.json(); } catch (e) { /* بدنه خالی */ }
  if (!res.ok) {
    const err = new Error(data?.error || 'نشد، دوباره بزن.');
    err.field = data?.field || '';
    err.status = res.status;
    throw err;
  }
  return data;
}

// توکن تازه برای SignalR و درخواست‌ها؛ اگر نزدیک انقضاست اول رفرش می‌شود.
export async function freshToken() {
  if (accessToken && Date.now() < expiresAt - 30000) return accessToken;
  const user = await refresh();
  return user ? accessToken : null;
}

// رفرش تک‌پروازی است؛ دو فراخوان هم‌زمان یک درخواست می‌فرستند تا چرخش
// توکن با خودش رقابت نکند و نشست بسته نشود.
let refreshing = null;
export function refresh() {
  refreshing ??= (async () => {
    try {
      return applyAuth(await request('/api/auth/refresh', { method: 'POST' }));
    } catch (e) {
      clearAuth();
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function register({ displayName, username, password, avatarMeme, avatarBlob }) {
  const form = new FormData();
  form.append('displayName', displayName);
  form.append('username', username);
  form.append('password', password);
  if (avatarBlob) form.append('avatar', avatarBlob, 'avatar.jpg');
  else if (avatarMeme) form.append('avatarMeme', avatarMeme);
  return applyAuth(await request('/api/auth/register', { method: 'POST', body: form }));
}

export async function login(username, password) {
  return applyAuth(await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  }));
}

export async function logout() {
  try { await request('/api/auth/logout', { method: 'POST' }); } catch (e) { /* خروج محلی قطعی است */ }
  clearAuth();
}

export async function updateProfile({ displayName, avatarMeme, avatarBlob }) {
  await freshToken();
  const form = new FormData();
  form.append('displayName', displayName);
  if (avatarBlob) form.append('avatar', avatarBlob, 'avatar.jpg');
  else form.append('avatarMeme', avatarMeme || 'none');
  currentUser = await request('/api/auth/profile', { method: 'PUT', body: form });
  return currentUser;
}

export async function changePassword(currentPassword, newPassword) {
  await freshToken();
  await request('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  // سرور همهٔ نشست‌ها را بسته؛ با رمز تازه دوباره وارد می‌شویم.
  return login(currentUser.username, newPassword);
}

// عکس آپلودی قبل از ارسال مربعی و کوچک می‌شود تا هم سریع باشد هم پروفایل تمیز دیده شود.
export async function shrinkAvatar(file) {
  const bitmap = await createImageBitmap(file);
  const size = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap,
    (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size,
    0, 0, 256, 256);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
}
