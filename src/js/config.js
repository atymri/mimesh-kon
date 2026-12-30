// آدرس بک‌اند فقط همین‌جا تنظیم می‌شود (docs/DEPLOY.md).
// فرانت از همان بک‌اند روی MonsterASP سرو می‌شود؛ پس روی همان مبدأ وصل می‌شویم
// و تا وقتی HTTPS (تیکت 14000) فعال نشده، روی HTTP هم ساخت اتاق کار می‌کند.
export const BACKEND_URL = 'https://mimesh-kon.runasp.net';

// برای تست محلی: ?backend=http://127.0.0.1:5080
// وقتی فرانت روی localhost سرو می‌شود، پیش‌فرض بک‌اند محلی است.
// وقتی فرانت روی دامنهٔ خود بک‌اند سرو می‌شود، همان مبدأ (origin) بک‌اند است.
export function backendUrl(search = globalThis.location?.search ?? '',
                           hostname = globalThis.location?.hostname ?? '',
                           origin = globalThis.location?.origin ?? '') {
  const q = new URLSearchParams(search);
  if (q.get('backend')) return q.get('backend').replace(/\/$/, '');
  if (hostname === 'localhost' || hostname === '127.0.0.1') return 'http://127.0.0.1:5080';
  if (hostname.endsWith('.runasp.net') && origin) return origin;
  return BACKEND_URL;
}
