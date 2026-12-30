// دادهٔ ثابت بازی: کارت‌های میم تازه (از صد میم پرکاربرد Imgflip گرفته و
// تک‌تک بررسی شدند؛ آن‌هایی که جای متن یا برچسب خالی داشتند حذف شدند).
// قاضی جملهٔ هر راند را خودش می‌نویسد، پس جملهٔ آماده‌ای در کار نیست.
export const CARDS = [
  { name: "distracted-boyfriend", img: "assets/memes/distracted-boyfriend.jpg" },
  { name: "always-has-been", img: "assets/memes/always-has-been.jpg" },
  { name: "anakin-padme-4-panel", img: "assets/memes/anakin-padme-4-panel.jpg" },
  { name: "disaster-girl", img: "assets/memes/disaster-girl.jpg" },
  { name: "epic-handshake", img: "assets/memes/epic-handshake.jpg" },
  { name: "x-x-everywhere", img: "assets/memes/x-x-everywhere.jpg" },
  { name: "waiting-skeleton", img: "assets/memes/waiting-skeleton.jpg" },
  { name: "sad-pablo-escobar", img: "assets/memes/sad-pablo-escobar.jpg" },
  { name: "woman-yelling-at-cat", img: "assets/memes/woman-yelling-at-cat.jpg" },
  { name: "one-does-not-simply", img: "assets/memes/one-does-not-simply.jpg" },
  { name: "y-all-got-any-more-of-that", img: "assets/memes/y-all-got-any-more-of-that.jpg" },
  { name: "mocking-spongebob", img: "assets/memes/mocking-spongebob.jpg" },
  { name: "absolute-cinema", img: "assets/memes/absolute-cinema.jpg" },
  { name: "you-guys-are-getting-paid", img: "assets/memes/you-guys-are-getting-paid.jpg" },
  { name: "is-this-a-pigeon", img: "assets/memes/is-this-a-pigeon.jpg" },
  { name: "ancient-aliens", img: "assets/memes/ancient-aliens.jpg" },
  { name: "bike-fall", img: "assets/memes/bike-fall.jpg" },
  { name: "squidward-window", img: "assets/memes/squidward-window.jpg" },
  { name: "oprah-you-get-a", img: "assets/memes/oprah-you-get-a.jpg" },
  { name: "mother-ignoring-kid-drowning-in-a-pool", img: "assets/memes/mother-ignoring-kid-drowning-in-a-pool.jpg" },
  { name: "buff-doge-vs-cheems", img: "assets/memes/buff-doge-vs-cheems.jpg" },
  { name: "this-is-fine", img: "assets/memes/this-is-fine.jpg" },
  { name: "megamind-peeking", img: "assets/memes/megamind-peeking.jpg" },
  { name: "pawn-stars-best-i-can-do", img: "assets/memes/pawn-stars-best-i-can-do.jpg" },
  { name: "they-don-t-know", img: "assets/memes/they-don-t-know.jpg" },
  { name: "hide-the-pain-harold", img: "assets/memes/hide-the-pain-harold.jpg" },
  { name: "roll-safe-think-about-it", img: "assets/memes/roll-safe-think-about-it.jpg" },
  { name: "soldier-protecting-sleeping-child", img: "assets/memes/soldier-protecting-sleeping-child.jpg" },
  { name: "monkey-puppet", img: "assets/memes/monkey-puppet.jpg" },
  { name: "i-bet-he-s-thinking-about-other-women", img: "assets/memes/i-bet-he-s-thinking-about-other-women.jpg" },
  { name: "charlie-conspiracy-always-sunny-in-philidelphia", img: "assets/memes/charlie-conspiracy-always-sunny-in-philidelphia.jpg" },
  { name: "spider-man-triple", img: "assets/memes/spider-man-triple.jpg" },
  { name: "two-guys-on-a-bus", img: "assets/memes/two-guys-on-a-bus.jpg" },
  { name: "evil-kermit", img: "assets/memes/evil-kermit.jpg" },
  { name: "three-headed-dragon", img: "assets/memes/three-headed-dragon.jpg" },
  { name: "bad-luck-brian", img: "assets/memes/bad-luck-brian.jpg" },
  { name: "imagination-spongebob", img: "assets/memes/imagination-spongebob.jpg" },
  { name: "where-monkey", img: "assets/memes/where-monkey.jpg" },
  { name: "all-my-homies-hate", img: "assets/memes/all-my-homies-hate.jpg" },
  { name: "grim-reaper-knocking-door", img: "assets/memes/grim-reaper-knocking-door.jpg" },
  { name: "laughing-leo", img: "assets/memes/laughing-leo.jpg" },
  { name: "a-train-hitting-a-school-bus", img: "assets/memes/a-train-hitting-a-school-bus.jpg" },
  { name: "flex-tape", img: "assets/memes/flex-tape.jpg" },
  { name: "anime-girl-hiding-from-terminator", img: "assets/memes/anime-girl-hiding-from-terminator.jpg" },
  { name: "sleeping-shaq", img: "assets/memes/sleeping-shaq.jpg" },
  { name: "you-know-i-m-something-of-a-scientist-myself", img: "assets/memes/you-know-i-m-something-of-a-scientist-myself.jpg" },
  { name: "spiderman-pointing-at-spiderman", img: "assets/memes/spiderman-pointing-at-spiderman.jpg" },
  { name: "grandma-finds-the-internet", img: "assets/memes/grandma-finds-the-internet.jpg" },
  { name: "inhaling-seagull", img: "assets/memes/inhaling-seagull.jpg" },
  { name: "scooby-doo-mask-reveal", img: "assets/memes/scooby-doo-mask-reveal.jpg" },
  { name: "domino-effect", img: "assets/memes/domino-effect.jpg" },
  { name: "aj-styles-undertaker", img: "assets/memes/aj-styles-undertaker.jpg" },
  { name: "surprised-pikachu", img: "assets/memes/surprised-pikachu.jpg" },
  { name: "whisper-and-goosebumps", img: "assets/memes/whisper-and-goosebumps.jpg" },
  { name: "futurama-fry", img: "assets/memes/futurama-fry.jpg" },
  { name: "say-the-line-bart-simpsons", img: "assets/memes/say-the-line-bart-simpsons.jpg" },
  { name: "megamind-no-bitches", img: "assets/memes/megamind-no-bitches.jpg" },
  { name: "who-killed-hannibal", img: "assets/memes/who-killed-hannibal.jpg" },
  { name: "leonardo-dicaprio-cheers", img: "assets/memes/leonardo-dicaprio-cheers.jpg" },
  { name: "gus-fring-we-are-not-the-same", img: "assets/memes/gus-fring-we-are-not-the-same.jpg" },
  { name: "blank-nut-button", img: "assets/memes/blank-nut-button.jpg" },
  { name: "i-m-the-captain-now", img: "assets/memes/i-m-the-captain-now.jpg" },
  { name: "two-paths", img: "assets/memes/two-paths.jpg" },
  { name: "bugs-bunny-communist", img: "assets/memes/bugs-bunny-communist.jpg" },
  { name: "but-that-s-none-of-my-business", img: "assets/memes/but-that-s-none-of-my-business.jpg" },
  { name: "star-wars-yoda", img: "assets/memes/star-wars-yoda.jpg" },
  { name: "yo-dawg-heard-you", img: "assets/memes/yo-dawg-heard-you.jpg" },
  { name: "here-it-comes", img: "assets/memes/here-it-comes.jpg" },
];

export const ROUNDS = 6;
// دست با ۱۰ کارت شروع می‌شود و پر نمی‌شود: راند ۱ ده کارت، راند ۶ پنج کارت.
export const HAND = 10;
export const MAXP = 6;
export const MINP = 3;

export function cardImg(id) { return CARDS[id].img; }

// پنج میم کلاژ صفحهٔ اصلی، به همان ترتیب موکاپ تأییدشده.
export const COLLAGE = ['absolute-cinema', 'laughing-leo', 'where-monkey', 'megamind-peeking', 'squidward-window']
  .map((n) => CARDS.findIndex((c) => c.name === n));

