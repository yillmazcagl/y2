export type CharacterId = 'yilmaz' | 'fadime';
export type GameMode = 'title' | 'playing' | 'paused' | 'gameover';
export type GameOutcome = 'none' | 'caught' | 'victory';
export type MonsterFSM = 'DORMANT' | 'STALK' | 'SPRINT_CHASE' | 'STUNNED' | 'KILL_CAPTURE';

export type PuzzleType =
  | 'keycard'
  | 'dual_switch'
  | 'wall_code'
  | 'ordered_switches'
  | 'symbol_match'
  | 'color_sequence'
  | 'final_rescue';

export const PHYSICS = {
  PLAYER_RADIUS: 0.38,
  EYE_HEIGHT: 1.62,
  PLAYER_HEIGHT: 1.78,
  WALK_SPEED: 4.4,
  SPRINT_SPEED: 6.5,
  CARRY_SPEED: 4.05,
  JUMP_VEL: 6.9,
  GRAVITY: -18.5,
  COYOTE_TIME: 0.12,
  JUMP_BUFFER: 0.13,
  WATER_TRIGGER_Y: 0.05,
  WATER_FLOOR_Y: -0.35,
  STUN_DURATION: 6.0,
  STUN_COOLDOWN: 0.75,
  STUN_RANGE: 28.0,
  STUN_HIT_RADIUS: 0.82,
  MONSTER_KILL_DIST: 1.35,
  MONSTER_STALK_MIN: 3.3,
  MONSTER_STALK_MAX: 4.2,
  INTERACT_DIST: 3.0,
  OGLU_MSG_INTERVAL_MIN: 28.0,
  OGLU_MSG_INTERVAL_MAX: 44.0,
  OGLU_MSG_DURATION: 4.2,
  BLOCKS_PER_ROOM: 250,
  CELL_SIZE: 4.0,
  FOV: 72,
  STAMINA_DRAIN: 28,
  STAMINA_REGEN: 18,
} as const;

export interface CharacterProfile {
  id: CharacterId;
  name: string;
  roleLabel: string;
  lightHex: number;
  lightCss: string;
  lightTemp: string;
  coatColor: number;
  accentHex: string;
  initials: string;
}

export const CHARACTERS: Record<CharacterId, CharacterProfile> = {
  yilmaz: {
    id: 'yilmaz',
    name: 'Yılmaz',
    roleLabel: 'Soğuk Fener · 6200K',
    lightHex: 0xe0f4ff,
    lightCss: '#e0f4ff',
    lightTemp: '6200K',
    coatColor: 0x314e6b,
    accentHex: '#56ccf2',
    initials: 'Y',
  },
  fadime: {
    id: 'fadime',
    name: 'Fadime',
    roleLabel: 'Sıcak Fener · 4800K',
    lightHex: 0xfff4db,
    lightCss: '#fff4db',
    lightTemp: '4800K',
    coatColor: 0x6b4752,
    accentHex: '#f6c879',
    initials: 'F',
  },
};

export interface LevelSpec {
  level: number;
  title: string;
  subtitle: string;
  theme: 'dannio_factory' | 'pillar_maze' | 'deep_water' | 'blackout' | 'fast_parkour' | 'parallel_corridor' | 'final_arena';
  puzzleType: PuzzleType;
  fogColor: number;
  fogDensity: number;
  bgColor: number;
  waterDeepColor: number;
  waterShallowColor: number;
  monsterSpeed: number;
  hasGun: boolean;
  startingAmmo: number;
  extraAmmo: number;
  ambientIntensity: number;
  ceilingLightIntensity: number;
  lightColor: number;
  objectiveHint: string;
  oglusMainMessage: string;
  oglusExtraMessages: string[];
  width: number;
  depth: number;
  roomHeight: number;
  symbolPalette?: string[];
  colorPalette?: Array<{ id: string; label: string; css: string; hex: number }>;
  avatarAccent: string;
}

export const SYMBOL_LIST = ['▲', '●', '◆', '+', '★'];

export const COLOR_SEQUENCE_PALETTE = [
  { id: 'red', label: 'Kırmızı', css: '#ff5252', hex: 0xff5252 },
  { id: 'blue', label: 'Mavi', css: '#40c4ff', hex: 0x40c4ff },
  { id: 'yellow', label: 'Sarı', css: '#ffd740', hex: 0xffd740 },
  { id: 'green', label: 'Yeşil', css: '#69f0ae', hex: 0x69f0ae },
];

/**
 * 7 Chapters strictly following the PDF design guide, with Chapter 1 customized
 * to feature the abandoned flooded "Dannio Fabrikası" requested by the user.
 * NOTE: Oğluş messages strictly avoid forbidden family words.
 */
export const LEVELS: LevelSpec[] = [
  {
    level: 1,
    title: 'Dannio Fabrikası & Giriş Havuzu',
    subtitle: 'Isınma · Süt ve Üretim Hattı',
    theme: 'dannio_factory',
    puzzleType: 'keycard',
    fogColor: 0x163d37,
    fogDensity: 0.021,
    bgColor: 0x163d37,
    waterDeepColor: 0x09302c,
    waterShallowColor: 0x26796d,
    monsterSpeed: 6.4,
    hasGun: false,
    startingAmmo: 0,
    extraAmmo: 0,
    ambientIntensity: 0.95,
    ceilingLightIntensity: 1.5,
    lightColor: 0xe6f7f0,
    objectiveHint: 'Kırık sütunun arkasındaki Anahtar Kartı al ve çıkış kapısına git',
    oglusMainMessage: 'Neredesiniz? Beni kurtarmaya gelin...',
    oglusExtraMessages: [
      'Burada çok su var, dikkatli yürüyün!',
      'Sarı taşların üstünden gelin!',
      'Eski fabrikanın ışıkları yanıyor!',
    ],
    width: 48,
    depth: 52,
    roomHeight: 8.0,
    avatarAccent: '#7fe3c4',
  },
  {
    level: 2,
    title: 'Sütunlu Labirent',
    subtitle: 'Eşzamanlı Şalterler',
    theme: 'pillar_maze',
    puzzleType: 'dual_switch',
    fogColor: 0x0d2e2a,
    fogDensity: 0.032,
    bgColor: 0x0d2e2a,
    waterDeepColor: 0x072421,
    waterShallowColor: 0x1b5e54,
    monsterSpeed: 6.9,
    hasGun: false,
    startingAmmo: 0,
    extraAmmo: 0,
    ambientIntensity: 0.72,
    ceilingLightIntensity: 1.0,
    lightColor: 0xd8efe6,
    objectiveHint: 'İki duvar şalterini (A ve B) eşzamanlı indir',
    oglusMainMessage: 'Burası çok büyük, çabuk gelin!',
    oglusExtraMessages: [
      'Sütunların arasında kaybolmayın!',
      'İkiniz birlikte açabilirsiniz!',
    ],
    width: 48,
    depth: 48,
    roomHeight: 7.4,
    avatarAccent: '#90d8f0',
  },
  {
    level: 3,
    title: 'Derin Su',
    subtitle: 'İlk Silah: Şok Tabancası',
    theme: 'deep_water',
    puzzleType: 'wall_code',
    fogColor: 0x0b2928,
    fogDensity: 0.028,
    bgColor: 0x0b2928,
    waterDeepColor: 0x06201f,
    waterShallowColor: 0x17524c,
    monsterSpeed: 7.5,
    hasGun: true,
    startingAmmo: 4,
    extraAmmo: 0,
    ambientIntensity: 0.68,
    ceilingLightIntensity: 0.95,
    lightColor: 0xcbe8ea,
    objectiveHint: '4 duvar şifresini bul ve çıkış paneline gir (Stun Gun hazır)',
    oglusMainMessage: 'Suya dokunmayın, canavar çok hızlı!',
    oglusExtraMessages: [
      'Duvarlardaki sayılara bakın!',
      'Işıklı şeyi yerden alın!',
    ],
    width: 50,
    depth: 50,
    roomHeight: 8.2,
    avatarAccent: '#48d6f5',
  },
  {
    level: 4,
    title: 'Karanlık Kat',
    subtitle: 'Elektrik Kesintisi',
    theme: 'blackout',
    puzzleType: 'ordered_switches',
    fogColor: 0x040f0e,
    fogDensity: 0.056,
    bgColor: 0x040f0e,
    waterDeepColor: 0x031110,
    waterShallowColor: 0x0b2d2a,
    monsterSpeed: 7.4,
    hasGun: false,
    startingAmmo: 0,
    extraAmmo: 0,
    ambientIntensity: 0.24,
    ceilingLightIntensity: 0.0,
    lightColor: 0x2a4543,
    objectiveHint: 'Karanlıkta 3 şalteri sırayla indir (I → II → III)',
    oglusMainMessage: 'Çok karanlık oldu, el fenerini açın...',
    oglusExtraMessages: [
      'Sırayla açarsanız ışık gelir!',
      'Birbirinizden ayrılmayın!',
    ],
    width: 48,
    depth: 48,
    roomHeight: 6.8,
    avatarAccent: '#ffd166',
  },
  {
    level: 5,
    title: 'Hızlı Parkur',
    subtitle: 'Yüksek Hız · 3 Sembol',
    theme: 'fast_parkour',
    puzzleType: 'symbol_match',
    fogColor: 0x0b2928,
    fogDensity: 0.031,
    bgColor: 0x0b2928,
    waterDeepColor: 0x062120,
    waterShallowColor: 0x1a5f58,
    monsterSpeed: 8.8,
    hasGun: true,
    startingAmmo: 5,
    extraAmmo: 0,
    ambientIntensity: 0.72,
    ceilingLightIntensity: 1.05,
    lightColor: 0xdff2ec,
    objectiveHint: 'Sütunlardaki 3 sembolü sırasıyla çıkış panelinde eşleştir',
    oglusMainMessage: 'Az kaldı, öpmeye gelin beni!',
    oglusExtraMessages: [
      'Çok hızlı koşuyor, onu durdurun!',
      'Sütunlardaki şekillere bakın!',
    ],
    width: 46,
    depth: 56,
    roomHeight: 8.4,
    symbolPalette: SYMBOL_LIST,
    avatarAccent: '#f7a8b8',
  },
  {
    level: 6,
    title: 'Derin Havuz',
    subtitle: 'Bebekten İlk İz',
    theme: 'parallel_corridor',
    puzzleType: 'color_sequence',
    fogColor: 0x0c2c2b,
    fogDensity: 0.034,
    bgColor: 0x0c2c2b,
    waterDeepColor: 0x06201f,
    waterShallowColor: 0x195750,
    monsterSpeed: 8.0,
    hasGun: false,
    startingAmmo: 0,
    extraAmmo: 0,
    ambientIntensity: 0.65,
    ceilingLightIntensity: 0.9,
    lightColor: 0xd4ece6,
    objectiveHint: 'Sol koridordaki 4 renk sırasını oku, sağdaki panelde gir',
    oglusMainMessage: 'Sesinizi duyuyorum, hemen yan odadayım!',
    oglusExtraMessages: [
      'Beşiğimi buldunuz mu?',
      'Renkleri birbirine söyleyin!',
    ],
    width: 38,
    depth: 58,
    roomHeight: 7.4,
    colorPalette: COLOR_SEQUENCE_PALETTE,
    avatarAccent: '#b8f09c',
  },
  {
    level: 7,
    title: 'FİNAL — Oğluş\'u Kurtar!',
    subtitle: 'Sürekli Saldırı · Kucakta Kaçış',
    theme: 'final_arena',
    puzzleType: 'final_rescue',
    fogColor: 0x193f38,
    fogDensity: 0.023,
    bgColor: 0x193f38,
    waterDeepColor: 0x0a302b,
    waterShallowColor: 0x267569,
    monsterSpeed: 8.3,
    hasGun: true,
    startingAmmo: 5,
    extraAmmo: 2,
    ambientIntensity: 0.92,
    ceilingLightIntensity: 1.35,
    lightColor: 0xfff0cc,
    objectiveHint: 'Ortadaki adacıktan Oğluş\'u kucağına al ve ışıklı kapıya koş!',
    oglusMainMessage: 'Beni buldunuz! Şimdi buradan kaçalım!',
    oglusExtraMessages: [
      'Beni sıkı tutun, koşun!',
      'Kapı görünüyor, başardık!',
    ],
    width: 48,
    depth: 56,
    roomHeight: 9.0,
    avatarAccent: '#ffe082',
  },
];

export const FORBIDDEN_OGLU_WORDS = ['anne', 'baba', 'annem', 'babam', 'anneciğim', 'babacığım'];
