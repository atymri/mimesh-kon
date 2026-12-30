// دادهٔ ثابت بازی: کارت‌های میم و جمله‌ها.
export const CARDS = [
  {
    "name": "ancient-aliens",
    "img": "assets/memes/ancient-aliens.jpg"
  },
  {
    "name": "clown-applying-makeup",
    "img": "assets/memes/clown-applying-makeup.jpg"
  },
  {
    "name": "disaster-girl",
    "img": "assets/memes/disaster-girl.jpg"
  },
  {
    "name": "distracted-boyfriend",
    "img": "assets/memes/distracted-boyfriend.jpg"
  },
  {
    "name": "epic-handshake",
    "img": "assets/memes/epic-handshake.jpg"
  },
  {
    "name": "hide-the-pain-harold",
    "img": "assets/memes/hide-the-pain-harold.jpg"
  },
  {
    "name": "is-this-a-pigeon",
    "img": "assets/memes/is-this-a-pigeon.jpg"
  },
  {
    "name": "mocking-spongebob",
    "img": "assets/memes/mocking-spongebob.jpg"
  },
  {
    "name": "monkey-puppet",
    "img": "assets/memes/monkey-puppet.jpg"
  },
  {
    "name": "one-does-not-simply",
    "img": "assets/memes/one-does-not-simply.jpg"
  },
  {
    "name": "sad-pablo-escobar",
    "img": "assets/memes/sad-pablo-escobar.jpg"
  },
  {
    "name": "spider-man-triple",
    "img": "assets/memes/spider-man-triple.jpg"
  },
  {
    "name": "spiderman-pointing-at-spiderman",
    "img": "assets/memes/spiderman-pointing-at-spiderman.jpg"
  },
  {
    "name": "surprised-pikachu",
    "img": "assets/memes/surprised-pikachu.jpg"
  },
  {
    "name": "this-is-fine",
    "img": "assets/memes/this-is-fine.jpg"
  },
  {
    "name": "waiting-skeleton",
    "img": "assets/memes/waiting-skeleton.jpg"
  },
  {
    "name": "woman-yelling-at-cat",
    "img": "assets/memes/woman-yelling-at-cat.jpg"
  }
];

export const SENTENCES = [
  "وقتی مامان می‌گه زود برگرد ولی مهمونی تازه شروع شده…",
  "وقتی اینترنت وسط دانلود، دمِ آخر قطع می‌شه…",
  "وقتی استاد می‌گه این سؤال توی امتحان نمیاد…",
  "وقتی ساعت پنج صبحه و هنوز بیداری…",
  "وقتی یکی می‌گه فقط پنج دقیقه دیگه…",
  "وقتی شارژ گوشی روی یک درصده و شارژر خونه نیست…",
  "وقتی توی گروه خانوادگی اشتباهی یه چیز می‌فرستی…",
  "وقتی مدیر می‌گه یه جلسهٔ کوتاه داریم…",
  "وقتی قیمت رو می‌بینی و وانمود می‌کنی مهم نیست…",
  "وقتی دوستت می‌گه من نزدیکم، در حالی که تازه از خونه راه افتاده…",
  "وقتی دوشنبه صبحه و آلارم رو سه بار عقب انداختی…",
  "وقتی غذا رو چشیدی و فهمیدی نمک یادت رفته…",
  "وقتی یکی ازت عکس می‌گیره و می‌گه طبیعی باش…",
  "وقتی وای‌فای قطع می‌شه و همه به تو نگاه می‌کنن…",
  "وقتی می‌گی از فردا رژیم می‌گیرم…",
  "وقتی توی صف وایسادی و صف کناری سریع‌تر می‌ره…"
];

export const ROUNDS = 6;
export const HAND = 4;
export const MAXP = 6;
export const MINP = 3;

export function cardImg(id) { return CARDS[id].img; }
