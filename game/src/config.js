// Every tuning number and colour for Turbo Turf Cup in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends on
// the screen size. All distances are logical pixels, all times are seconds.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/**
 * The pitch rectangle, in world coordinates. The pitch grew ~1.45x in each
 * dimension (1100x592 -> 1595x858) so 8v8 has room to breathe; the broadcast
 * camera (render.js) shows a window of it, so the pitch no longer fits inside
 * the 1280x720 logical field — FIELD is screen space, PITCH is world space.
 * Distance-like tuning below scaled with the pitch (~x1.45), ball speeds by
 * ~x1.35 and player speeds by ~x1.12, so the game keeps its pace and shape.
 */
export const PITCH = { x: 90, y: 64, width: 1595, height: 858 };

/** Goal mouth height, centred on each goal line. */
export const GOAL = { mouth: 218, depth: 38 };

export const BALL = {
  radius: 7,
  friction: 0.42, // fraction of velocity kept after one second of rolling
  maxSpeed: 1690,
  dribbleOffset: 15,
};

export const PLAYER = {
  radius: 13,
  walkSpeed: 230,
  sprintSpeed: 353,
  accel: 1680,
  staminaMax: 1,
  staminaDrain: 0.26, // per second while sprinting (longer runs on the bigger pitch)
  staminaRegen: 0.24, // per second while not sprinting: recovery you can feel
  tackleRange: 32,
  tackleCooldown: 0.9,
  controlRange: 27, // how close the ball must be to gain control of it
};

export const KICK = {
  passSpeed: 756,
  passLead: 0.32, // seconds of receiver motion a pass aims ahead by
  shootSpeed: 1094,
  shootChargeTime: 0.65, // hold shoot this long for full power
  shootMinPower: 0.35,
  clearSpeed: 864,
};

/** Anime-style special techniques (hissatsu), paid for from a team Technique Points meter. */
export const TECHNIQUE = {
  max: 100,
  gainPossession: 3.2, // TP per second while your team holds the ball
  gainPass: 5, // TP when a pass is received
  gainTackle: 12, // TP for winning the ball
  shotCost: 50,
  dashCost: 35,
  slideCost: 30,
  godHandCost: 40, // keeper's answering technique against a special shot
  shotSpeed: 1512,
  dashSeconds: 1.05,
  dashScale: 1.75,
  bannerSeconds: 1.6,
};

export const KEEPER = {
  speed: 291,
  diveSpeed: 810,
  diveRange: 341, // ball distance at which the keeper commits to a dive
  reach: 48,
  holdTime: 0.7, // pause with the ball before distributing
};

/** Difficulty levels for the Wave FC AI: pace, decision speed, keeper reaction, aim. */
export const DIFFICULTY = {
  rookie: { label: 'ROOKIE', aiSpeed: 0.9, thinkMul: 1.4, keeperReact: 0.34, shootErr: 96, techniqueChance: 0.05 },
  pro: { label: 'PRO', aiSpeed: 1, thinkMul: 1, keeperReact: 0.2, shootErr: 64, techniqueChance: 0.12 },
  legend: { label: 'LEGEND', aiSpeed: 1.07, thinkMul: 0.78, keeperReact: 0.1, shootErr: 38, techniqueChance: 0.2 },
};

/** Hold PASS at least this long (seconds) and release for a through ball instead of a pass to feet. */
export const PASS_HOLD_THROUGH = 0.22;

/** The lob (WE ○): a lofted long ball — a cross in the final third, a switch of play elsewhere. */
export const LOB = {
  speed: 972,
  loftSeconds: 1.05, // while the ball is up in the air, outfielders cannot intercept it
  crossRange: 580, // inside this distance to the goal, a lob becomes a cross into the box
};

/** The slide tackle (WE ○ without the ball): a committed lunge with a long recovery. */
export const SLIDE = {
  seconds: 0.3,
  speed: 482,
  reach: 70,
  winChance: 0.74,
  foulFromBehind: 0.55, // foul probability when a failed slide comes through the back of the carrier
  foulFrontal: 0.15,
  cooldown: 1.35, // tackle cooldown after a slide
  recovery: 0.6, // stumble when the slide wins nothing
};

/** Standing-tackle fouls: from behind is a foul waiting to happen; square in front is play on. */
export const FOUL = {
  fromBehind: 0.5,
  frontal: 0.06,
};

/** Set-piece restarts: how long play pauses to set each one, and the opponents' legal distance. */
export const RESTART = {
  throwInPause: 1.1,
  cornerPause: 1.4,
  freeKickPause: 1.1,
  goalKickPause: 0.7,
  legalDistance: 80,
};

/**
 * Anti-camping: no outfielder may linger in the OPPONENT's penalty box while the
 * ball is somewhere else. His timer runs only then, and clears the moment he
 * leaves the box or the ball comes into it. AI players steer out in good time;
 * only the human's player can actually be whistled.
 */
export const CAMP = {
  boxDepth: 186, // from the goal line — the penalty box exactly as drawn on the pitch
  boxHalfHeight: 218, // the drawn box is 436 tall, centred on the goal
  limit: 3.0, // seconds of continuous presence before the whistle
  warnRemaining: 1.5, // the human's countdown warning shows once this much is left
  aiExitAt: 2.0, // an AI player's timer passing this steers him out of the box
};

/** The keeper rush (WE △ on defence): the AI keeper charges the carrier on command. */
export const KEEPER_RUSH = {
  speedScale: 1.35, // of KEEPER.speed
  reach: 34, // distance at which the rushing keeper challenges for the ball
  winChance: 0.55, // smother the carrier; otherwise he is beaten and the ball pops loose
};

/** A match is two halves; the displayed clock runs scaled so a half shows 45:00. */
export const MATCH = {
  halfSeconds: 75,
  clockScale: 45 / 75, // displayed minutes per real second of a half
  kickoffPause: 1.1,
  goalPause: 2.6,
  endPause: 4,
};

/**
 * Match lengths the player picks on the setup screen, as total real playing time
 * across both halves. Whichever is chosen, the displayed clock still scales so
 * each half reads 45:00 (see clockText in world.js).
 */
export const MATCH_LENGTHS = {
  short: { label: 'SHORT', minutes: 2, halfSeconds: 60 },
  normal: { label: 'NORMAL', minutes: 4, halfSeconds: 120 },
  long: { label: 'LONG', minutes: 6, halfSeconds: 180 },
};

export const TEAM_HOME = {
  name: 'EMBER',
  fullName: 'Ember FC',
  kit: '#e2483d',
  kitDark: '#a92c24',
  shorts: '#ffffff',
};

export const TEAM_AWAY = {
  name: 'WAVE',
  fullName: 'Wave FC',
  kit: '#2f7fe0',
  kitDark: '#1d55a0',
  shorts: '#10243d',
};

export const SKIN_TONES = ['#f2c79b', '#c68863', '#8a5a3b', '#6e452a'];

/** Formation anchors per role, as fractions of the pitch (x toward the attacked goal). */
export const FORMATION = [
  { role: 'GK', x: 0.035, y: 0.5 },
  { role: 'DF', x: 0.22, y: 0.28 },
  { role: 'DF', x: 0.22, y: 0.72 },
  { role: 'MF', x: 0.42, y: 0.5 },
  { role: 'MF', x: 0.48, y: 0.22 },
  { role: 'MF', x: 0.48, y: 0.78 },
  { role: 'FW', x: 0.68, y: 0.38 },
  { role: 'FW', x: 0.68, y: 0.62 },
];

export const PALETTE = {
  backdrop: '#0d1526',
  standA: '#27354f',
  standB: '#1d2a40',
  board: '#f5f7fa',
  grassA: '#3f9e4d',
  grassB: '#359145',
  line: 'rgba(255,255,255,0.92)',
  panel: 'rgba(10,16,28,0.82)',
  text: '#f4f7fb',
  muted: '#9fb0c3',
  gold: '#f2c94c',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'turbo-turf-cup.best';
