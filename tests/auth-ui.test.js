import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { login } from '../src/js/auth.js';

test('خطای شبکه فارسی است، نه Failed to fetch', async () => {
  const old = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  try {
    await assert.rejects(login('atymri', '12345678'),
      /به سرور وصل نشدیم\. اینترنتت رو چک کن و دوباره بزن\./);
  } finally { globalThis.fetch = old; }
});

test('فیلدها و دکمه‌ها ۵۶ پیکسل و بدون فشرده‌شدن در ستون صفحه‌اند', () => {
  const css = readFileSync(new URL('../src/css/main.css', import.meta.url), 'utf8');
  assert.match(css, /--ctl:56px/);
  assert.match(css, /\.btn,input,\.sheet button\{height:var\(--ctl\);min-height:var\(--ctl\);flex:none\}/);
  assert.match(css, /\.codeInput\{height:var\(--ctl\)/);
});
