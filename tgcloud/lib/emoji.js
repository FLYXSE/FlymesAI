// Premium (custom) emoji from the "FLYMES · @FlymesAI" set
// (https://t.me/addemoji/flymesai_by_IishkoEmojiBot).
//
// Telegram identifies a custom emoji by an opaque `custom_emoji_id`. The ids
// below were read from getStickerSet('flymesai_by_IishkoEmojiBot') and each pair
// is a real sticker of that set — do not invent ids here. If a sticker
// disappears upstream its id stops rendering, and `alt` (the plain glyph) is
// what viewers without the set see anyway.
//
// Three renderings are supported:
//   markdown  ![alt](tg://emoji?id=...)          — inside rich_message.markdown
//   html      <tg-emoji emoji-id="…">alt</tg-emoji> — inside parse_mode: HTML
//   block     { type: 'custom_emoji', … }         — inside rich_message.blocks
//
// Every helper returns the plain glyph when the name is unknown, so a typo
// degrades to a normal emoji instead of breaking the message.

export const EMOJI_SET = 'flymesai_by_IishkoEmojiBot';

// name → [fallback glyph, custom_emoji_id]
const EMOJI = {
  // People & mood
  wave: ['👋', '6152323506563458592'],
  clap: ['👏', '6152402684285559869'],
  thumbsup: ['👍', '6152355542724519047'],
  thumbsdown: ['👎', '6152006701185771087'],
  cool: ['😎', '6149709563697308639'],
  ninja: ['🥷', '6152434767691261089'],
  joy: ['😂', '6152172512693201022'],
  facepalm: ['🤦', '6152098312838195833'],
  skull: ['💀', '6152066736238634070'],
  starStruck: ['🤩', '6152207559626335777'],
  ghost: ['👻', '6152446763534919863'],
  heartEyes: ['😍', '6152242782653130939'],
  sweat: ['😅', '6152143281145784023'],
  pleading: ['🥺', '6152117799104817363'],
  heartHands: ['🫶', '6152086007756891115'],
  kiss: ['😘', '6151964580441499823'],
  scream: ['😱', '6152152468080830908'],
  cry: ['😭', '6152432680337155581'],
  brokenHeart: ['💔', '6152176030271415563'],
  purpleHeart: ['💜', '6152292441065007235'],
  sleeping: ['😴', '6152252746977256190'],
  partyFace: ['🥳', '6152121574381070384'],
  smileHearts: ['🥰', '6152263617539483064'],
  orangeHeart: ['🧡', '6152308027501324154'],
  heart: ['❤️', '6151941838589666272'],
  twoHearts: ['💕', '6152102053754710914'],
  coder: ['🧑‍💻', '6152216239755240568'],
  cat: ['🐈', '6152415070971240731'],
  user: ['👤', '6152216239755240568'],
  users: ['👥', '6152323506563458592'],
  profile: ['👤', '6152216239755240568'],
  whale: ['🐋', '6152324262477702917'],

  robot: ['🤖', '6152171211318110499'],
  think: ['🤔', '6151967123062138941'],
  think2: ['🤔', '6152252021127783798'],
  sad: ['😢', '6152417961484233010'],
  scared: ['😱', '6152152468080830908'],
  sleepy: ['😴', '6152252746977256190'],
  silence: ['🤫', '6152058958052859690'],

  // Objects & tools
  settings: ['🔧', '6151938930896807008'],
  wrench: ['🔧', '6151938930896807008'],
  palette: ['🎨', '6152449194486409350'],
  brain: ['🧠', '6152051566414145529'],
  puzzle: ['🧩', '6152051566414145529'],
  bulb: ['💡', '6152122965950473233'],
  gem: ['💎', '6152314139239785726'],
  gem2: ['💎', '6152314139239785726'],
  gift: ['🎁', '6149889488467272997'],
  crown: ['👑', '6152473821828885446'],
  crown2: ['👑', '6151961531014718031'],
  target: ['🎯', '6151975519723200621'],
  target2: ['🎯', '6152038990749902625'],
  fire: ['🔥', '6152256599562921029'],
  fire2: ['🔥', '6152054083264980110'],
  money: ['💰', '6152401919781381245'],
  coin: ['💰', '6152201645456368974'],
  chart: ['📈', '6152259326867154090'],
  rocket: ['🚀', '6151924534166430214'],
  rocket2: ['🚀', '6152459360673998220'],
  sparkles: ['✨', '6152277679262412162'],
  magic: ['✨', '6152277679262412162'],
  pin: ['📌', '6152399166707345140'],
  speech: ['💬', '6152413898445168951'],
  bolt: ['⚡', '6151980321496640277'],
  dash: ['💨', '6152244586539394469'],
  boxing: ['🥊', '6151941907309143378'],
  phoneOff: ['📵', '6152138311868621935'],

  // Devices & media
  desktop: ['🖥', '6151990805511809084'],
  desktop2: ['🖥', '6152248602333817132'],
  laptop: ['💻', '6152026153092654077'],
  laptop2: ['💻', '6151986016623272693'],
  keyboard: ['⌨️', '6152209479476717259'],
  headphones: ['🎧', '6152210763671938580'],
  coffee: ['☕', '6149981654170477446'],
  coffee2: ['☕️', '6152201765715452488'],
  popcorn: ['🍿', '6152294515534210597'],
  popcorn2: ['🍿', '6151974287067587602'],

  // Communication & files
  channel: ['📢', '6152386187316177260'],
  announce: ['📣', '6152068505765161000'],
  megaphone: ['📣', '6152068505765161000'],
  loveLetter: ['💌', '6152413898445168951'],
  inbox: ['📥', '6152358592151299014'],
  book: ['📖', '6152399166707345140'],
  clipboard: ['📋', '6152399166707345140'],
  archive: ['🗄', '6152139261056394007'],
  search: ['🔍', '6152176601502066527'],
  magnifier: ['🔎', '6152351565584802427'],
  plane: ['✈️', '6152061861450753915'],
  lock: ['🔒', '6152305974506954998'],
  unlock: ['🔓', '6152014281803060869'],
  key: ['🔑', '6152014281803060869'],
  shield: ['🛡', '6152305974506954998'],
  shield2: ['🛡', '6152109389558851914'],

  // Marks & symbols
  check: ['✅', '6152290452495148238'],
  cross: ['❌', '6152469806034461297'],
  warning: ['⚠️', '6152436030411646771'],
  add: ['➕', '6152290452495148238'],
  star: ['⭐', '6152207559626335777'],
  starGold: ['🌟', '6152314139239785726'],
  party: ['🥳', '6152121574381070384'],
  ban: ['🚫', '6152138311868621935'],
  question: ['❓', '6151967123062138941'],
  info: ['ℹ', '6152122965950473233'],
  trash: ['🗑', '6152469806034461297'],
  refresh: ['🔄', '6151980321496640277'],
  hourglass: ['⏳', '6152400343528383336'],
  stopwatch: ['⏱', '6152086630527151214'],
  timer: ['⏱', '6152086630527151214'],
  sleep: ['💤', '6151940580164248009'],

  // Arrows & misc (the set has no arrows — closest matching icons)
  arrowLeft: ['⬅️', '6152358592151299014'],
  arrowRight: ['➡️', '6152061861450753915'],
  arrowUp: ['⬆️', '6151924534166430214'],
  arrowDown: ['⬇️', '6152358592151299014'],
  arrowBack: ['↩️', '6152358592151299014'],
};

const UNKNOWN = ['•', null];

function entry(name) {
  return EMOJI[name] ?? UNKNOWN;
}

/** The plain glyph — safe in tables, notifications and plain fallbacks. */
export function plain(name) {
  return entry(name)[0];
}

/** The custom emoji id, or null when the name is unknown. */
export function idOf(name) {
  return entry(name)[1] ?? null;
}

/** Rich-markdown rendering: `![alt](tg://emoji?id=…)`. */
export function md(name) {
  const [alt, id] = entry(name);
  return id ? `![${alt}](tg://emoji?id=${id})` : alt;
}

/** HTML rendering for parse_mode: 'HTML'. */
export function html(name) {
  const [alt, id] = entry(name);
  if (!id) return alt;
  return `<tg-emoji emoji-id="${id}">${alt}</tg-emoji>`;
}

/** Rich-block rendering (for `text: [...]` arrays). */
export function block(name) {
  const [alt, id] = entry(name);
  if (!id) return alt;
  return { type: 'custom_emoji', custom_emoji_id: id, alternative_text: alt };
}

/** True when the name maps to a real custom emoji (not the fallback). */
export function has(name) {
  return Boolean(entry(name)[1]);
}
