// آدرس بک‌اند فقط همین‌جا تنظیم می‌شود. بعد از ثبت‌نام MonsterASP و فعال شدن HTTPS،
// زیردامنه‌ای که پنل می‌دهد را جای این آدرس بگذار (docs/DEPLOY.md).
export const BACKEND_URL = 'https://REPLACE-ME.runasp.net';

// برای تست محلی: ?backend=http://127.0.0.1:5080
// وقتی فرانت روی localhost سرو می‌شود، پیش‌فرض بک‌اند محلی است.
export function backendUrl(search = globalThis.location?.search ?? '',
                           hostname = globalThis.location?.hostname ?? '') {
  const q = new URLSearchParams(search);
  if (q.get('backend')) return q.get('backend').replace(/\/$/, '');
  if (hostname === 'localhost' || hostname === '127.0.0.1') return 'http://127.0.0.1:5080';
  return BACKEND_URL;
}
