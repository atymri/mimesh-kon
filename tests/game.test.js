import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { CARDS, ROUNDS, HAND, COLLAGE } from '../src/js/data.js';
import { PROFILE_MEMES } from '../src/js/auth.js';

test('داده: ۲۲۲ کارت دستچین‌شده، عکس‌ها فایل واقعی‌اند', () => {
  assert.ok(CARDS.length >= 220, `فقط ${CARDS.length} کارت`);
  assert.equal(new Set(CARDS.map((c) => c.name)).size, CARDS.length);
  for (const c of CARDS) {
    assert.match(c.img, /^assets\/memes\/[a-z0-9-]+\.jpg$/);
    assert.ok(existsSync(new URL('../' + c.img, import.meta.url)), c.img);
  }
  // پنج میم کلاژ صفحهٔ اصلی همه در مجموعه‌اند.
  assert.equal(COLLAGE.length, 5);
  assert.ok(COLLAGE.every((i) => i >= 0 && i < CARDS.length));
});

test('عکس پروفایل: ۱۰ میم موکاپ، همه فایل واقعی‌اند', () => {
  assert.equal(PROFILE_MEMES.length, 10);
  for (const m of PROFILE_MEMES) {
    assert.ok(existsSync(new URL(`../assets/profile/${m}.jpg`, import.meta.url)), m);
  }
});

