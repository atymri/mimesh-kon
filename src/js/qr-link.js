// متن QR یا لینک ورود با ?room=4829 است یا خود کد چهاررقمی.
export function codeFromQr(text) {
  const s = String(text || '').trim();
  if (/^\d{4}$/.test(s)) return s;
  try {
    const room = new URL(s).searchParams.get('room');
    if (room && /^\d{4}$/.test(room)) return room;
  } catch (e) { /* لینک نیست */ }
  return null;
}
