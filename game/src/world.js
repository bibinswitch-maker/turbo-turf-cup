// Turbo Turf Cup's rules and state, with no drawing and no browser in it: two 8-a-side teams
// on a pitch, a ball with possession, passing, shooting, tackling, goalkeepers, kickoffs,
// a two-half match clock and a final whistle. step() advances one fixed step; what happens
// (goals, posts, saves, whistles) is queued as strings on state.events for the caller.

import { BALL, CAMP, DIFFICULTY, FOUL, FORMATION, GOAL, KEEPER, KEEPER_RUSH, KICK, LOB, MATCH, MATCH_LENGTHS, PASS_HOLD_THROUGH, PITCH, PLAYER, RESTART, SLIDE, TECHNIQUE } from './config.js';
import { createRandom } from './random.js';

export const EVENT_GOAL = 'goal';
export const EVENT_POST = 'post';
export const EVENT_SAVE = 'save';
export const EVENT_KICK = 'kick';
export const EVENT_WHISTLE = 'whistle';
export const EVENT_FULLTIME = 'fulltime';
export const EVENT_HISSATSU = 'hissatsu';
export const EVENT_DASH = 'dash';
export const EVENT_GODSAVE = 'godsave';
export const EVENT_CAMPING = 'camping';

/** The special techniques, by key: their banner names (all original to this game). */
export const TECHNIQUES = {
  shot: 'METEOR BREAKER!',
  dash: 'LIGHTNING DASH!',
  slide: 'PHANTOM SLIDE!',
  keeper: 'AEGIS PALM!',
};

const CENTRE_X = PITCH.x + PITCH.width / 2;
const CENTRE_Y = PITCH.y + PITCH.height / 2;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Which goal line a team attacks this half: team 0 attacks right in half 1, then swaps. */
function attackDir(state, team) {
  return (team === 0) === (state.half === 1) ? 1 : -1;
}

function goalX(state, team) {
  return attackDir(state, team) === 1 ? PITCH.x + PITCH.width : PITCH.x;
}

function ownGoalX(state, team) {
  return goalX(state, 1 - team);
}

function anchorFor(state, player) {
  const spot = FORMATION[player.slot];
  const dir = attackDir(state, player.team);
  const fx = dir === 1 ? spot.x : 1 - spot.x;
  // The whole formation breathes toward the ball: attack pushes up, defence drops back.
  const ballPull = (state.ball.x - CENTRE_X) / PITCH.width;
  let shift = clamp(ballPull * dir * 0.16, -0.13, 0.13);
  // Mentality: a team that is losing pushes its shape up the pitch to chase the game;
  // a team protecting a two-goal lead sits a little deeper.
  const goalDiff = state.score[player.team] - state.score[1 - player.team];
  shift += clamp(-goalDiff, -2, 2) * dir * 0.028;
  return {
    x: PITCH.x + clamp(fx + shift, 0.02, 0.98) * PITCH.width,
    y: PITCH.y + spot.y * PITCH.height,
  };
}

function makePlayer(team, slot, rng) {
  return {
    team,
    slot,
    role: FORMATION[slot].role,
    number: slot + 1 + (team === 1 ? 0 : 0),
    x: CENTRE_X,
    y: CENTRE_Y,
    vx: 0,
    vy: 0,
    face: team === 0 ? 0 : Math.PI,
    stamina: PLAYER.staminaMax,
    tackleCd: 0,
    campT: 0, // seconds spent camping in the opponent's box with the ball elsewhere
    campExit: false, // an AI camper past CAMP.aiExitAt: steer out of the box
    thinkCd: rng() * 0.3,
    stumble: 0,
    slideT: 0,
    slideDir: 0,
    slideResolved: false,
    rushLatch: false,
    dashT: 0,
    firstTouch: 0,
    diveT: 0,
    reactT: -1,
    diveY: 0,
    skin: Math.floor(rng() * 4),
    hair: Math.floor(rng() * 4),
    celebrate: 0,
  };
}

export function createWorld(seed) {
  const rng = createRandom(seed);
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let slot = 0; slot < FORMATION.length; slot += 1) players.push(makePlayer(team, slot, rng));
  }
  const state = {
    players,
    ball: { x: CENTRE_X, y: CENTRE_Y, vx: 0, vy: 0, owner: null, receiver: null, freeTimer: 0, special: 0, lastTouch: null, loft: 0 },
    score: [0, 0],
    stats: { shots: [0, 0], saves: [0, 0], possession: [0, 0] },
    tp: [30, 30],
    technique: null,
    feed: '',
    feedUntil: 0,
    half: 1,
    clock: 0,
    stoppage: 0, // real seconds of injury time added to this half (0 = not yet announced)
    stoppageMin: 0, // the displayed "+N'" that goes with it
    restart: null, // { type, team, taker } while a set piece is being set up
    campHintShown: false, // the "Don't camp in the box!" ticker hint fires once a match
    campBanner: null, // { until } while the GOAL CAMPING! banner is up
    keeperRush: false, // the human's held keeper-rush command for this step
    phase: 'kickoff',
    phaseTimer: MATCH.kickoffPause,
    kickoffTeam: 0,
    controlled: null,
    shootCharge: 0,
    shootHeldBefore: false,
    passHold: 0,
    passTap: false,
    diff: 'pro',
    playerTeam: 0, // which team the human controls (0 = Ember, 1 = Wave), chosen on the setup screen
    matchLength: 'normal', // key into MATCH_LENGTHS, chosen on the setup screen
    halfSeconds: MATCH_LENGTHS.normal.halfSeconds, // real seconds per half for the chosen length
    tutorial: null,
    lastScorer: null,
    events: [],
    demo: false,
    time: 0,
  };
  const world = {
    state,
    rng,
    reset() {
      state.score = [0, 0];
      state.stats = { shots: [0, 0], saves: [0, 0], possession: [0, 0] };
      state.tp = [30, 30];
      state.technique = null;
      state.feed = '';
      state.feedUntil = 0;
      state.half = 1;
      state.clock = 0;
      state.stoppage = 0;
      state.stoppageMin = 0;
      state.restart = null;
      state.campHintShown = false;
      state.campBanner = null;
      state.keeperRush = false;
      state.kickoffTeam = 0;
      state.lastScorer = null;
      state.shootCharge = 0;
      state.shootHeldBefore = false;
      state.passHold = 0;
      state.passTap = false;
      placeKickoff(state);
      // The human's player is their own team's centre midfielder, whichever team
      // they picked on the setup screen. playerTeam / matchLength / halfSeconds are
      // setup choices and deliberately survive a reset.
      state.controlled = state.players.find((p) => p.team === state.playerTeam && p.slot === 3) || state.controlled;
    },
  };
  placeKickoff(state);
  state.controlled = players[3]; // home centre midfield starts as the human's player
  return world;
}

function placeKickoff(state) {
  state.phase = 'kickoff';
  state.phaseTimer = MATCH.kickoffPause;
  state.ball.x = CENTRE_X;
  state.ball.y = CENTRE_Y;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.receiver = null;
  state.ball.special = 0;
  state.ball.through = false;
  state.ball.freeTimer = 0;
  state.ball.lastTouch = null;
  state.ball.loft = 0;
  state.restart = null;
  for (const player of state.players) {
    const anchor = anchorFor(state, player);
    player.x = anchor.x;
    player.y = anchor.y;
    player.vx = 0;
    player.vy = 0;
    player.stamina = PLAYER.staminaMax;
    player.celebrate = 0;
    // No transient state may leak across a reset: cooldowns, dives, stumbles,
    // dash timers and first-touch windows all start clean.
    player.tackleCd = 0;
    player.campT = 0;
    player.campExit = false;
    player.dashT = 0;
    player.slideT = 0;
    player.slideResolved = false;
    player.rushLatch = false;
    player.stumble = 0;
    player.diveT = 0;
    player.reactT = -1;
    player.diveY = 0;
    player.firstTouchT = 0;
    player.chargeT = 0;
    player.face = player.team === 0 ? 0 : Math.PI;
  }
  // The kicking team's centre midfielder takes the ball at the spot.
  const taker = state.players.find((p) => p.team === state.kickoffTeam && p.slot === 3);
  taker.x = CENTRE_X - attackDir(state, state.kickoffTeam) * 23;
  taker.y = CENTRE_Y;
  state.ball.owner = taker;
}

function looseBall(state, popSpeed, rng) {
  const ball = state.ball;
  ball.owner = null;
  ball.receiver = null;
  ball.freeTimer = 0.25;
  const angle = rng() * Math.PI * 2;
  ball.vx = Math.cos(angle) * popSpeed;
  ball.vy = Math.sin(angle) * popSpeed;
}

function kickBall(state, kicker, tx, ty, speed, receiver) {
  const ball = state.ball;
  const dx = tx - ball.x;
  const dy = ty - ball.y;
  const len = Math.hypot(dx, dy) || 1;
  ball.owner = null;
  ball.vx = (dx / len) * speed;
  ball.vy = (dy / len) * speed;
  ball.receiver = receiver || null;
  ball.through = 0;
  ball.loft = 0;
  ball.lastTouch = kicker.team;
  ball.freeTimer = 0.18;
  kicker.face = Math.atan2(dy, dx);
  state.events.push(EVENT_KICK);
}

/** The active difficulty settings (the AI opponent's, unless a demo is running). */
export function diffOf(state) {
  return DIFFICULTY[state.diff] || DIFFICULTY.pro;
}

/** Point the human at a new team (0 = Ember, 1 = Wave) and hand them its centre midfielder. */
export function setPlayerTeam(state, team) {
  state.playerTeam = team === 1 ? 1 : 0;
  state.controlled = state.players.find((p) => p.team === state.playerTeam && p.slot === 3) || state.controlled;
}

/** Apply a MATCH_LENGTHS key ('short' | 'normal' | 'long'); anything else falls back to normal. */
export function applyMatchLength(state, key) {
  const known = Object.prototype.hasOwnProperty.call(MATCH_LENGTHS, key);
  state.matchLength = known ? key : 'normal';
  state.halfSeconds = MATCH_LENGTHS[state.matchLength].halfSeconds;
}

function gainControl(state, player) {
  const wasReceiver = state.ball.receiver === player;
  const wasSpecial = state.ball.special > 0;
  state.ball.owner = player;
  state.ball.receiver = null;
  state.ball.special = 0;
  state.ball.through = 0;
  state.ball.lastTouch = player.team;
  state.ball.loft = 0;
  state.ball.vx = 0;
  state.ball.vy = 0;
  if (wasReceiver && !wasSpecial) {
    state.tp[player.team] = Math.min(TECHNIQUE.max, state.tp[player.team] + TECHNIQUE.gainPass);
    player.firstTouch = 0.4; // a clean first touch: the ball stays glued for a beat
  }
  if (player.team === state.playerTeam && !state.demo) {
    // Keep the human on the ball when their team wins it nearby; auto-switch to the carrier.
    state.controlled = player.role === 'GK' ? state.controlled : player;
  }
}

/** Announce a technique on the anime banner and charge its team for it. */
function fireTechnique(state, player, key, cost) {
  state.tp[player.team] = Math.max(0, state.tp[player.team] - cost);
  state.technique = { name: TECHNIQUES[key], team: player.team, until: state.time + TECHNIQUE.bannerSeconds };
}

/** The hissatsu shot: a blazing strike only a keeper technique can reliably stop. */
export function performSpecialShot(state, player, rng, aimY = null) {
  if (state.tp[player.team] < TECHNIQUE.shotCost) return false;
  fireTechnique(state, player, 'shot', TECHNIQUE.shotCost);
  state.stats.shots[player.team] += 1;
  const gx = goalX(state, player.team);
  const keeper = state.players.find((p) => p.team !== player.team && p.role === 'GK');
  let corner;
  if (aimY !== null && Math.abs(aimY) > 0.25) {
    corner = CENTRE_Y + clamp(aimY, -1, 1) * GOAL.mouth * 0.44;
  } else {
    corner = keeper && keeper.y > CENTRE_Y ? CENTRE_Y - GOAL.mouth * 0.3 : CENTRE_Y + GOAL.mouth * 0.3;
    if (rng) corner += (rng() - 0.5) * 76; // even a hissatsu can bend wide or kiss the post
  }
  kickBall(state, player, gx, corner, TECHNIQUE.shotSpeed, null);
  state.ball.special = 1;
  state.events.push(EVENT_HISSATSU);
  say(state, `${player.team === 0 ? 'Ember' : 'Wave'} unleash the Meteor Breaker!`);
  return true;
}

function startDash(state, player) {
  if (state.tp[player.team] < TECHNIQUE.dashCost) return false;
  fireTechnique(state, player, 'dash', TECHNIQUE.dashCost);
  player.dashT = TECHNIQUE.dashSeconds;
  state.events.push(EVENT_DASH);
  return true;
}

function specialSlide(state, player, carrier, rng) {
  if (state.tp[player.team] < TECHNIQUE.slideCost) return false;
  if (distance(player.x, player.y, carrier.x, carrier.y) > 171) return false;
  fireTechnique(state, player, 'slide', TECHNIQUE.slideCost);
  // The lunge covers most of the gap in one explosive movement.
  player.x += (carrier.x - player.x) * 0.62;
  player.y += (carrier.y - player.y) * 0.62;
  player.face = Math.atan2(carrier.y - player.y, carrier.x - player.x);
  if (rng() < 0.85) {
    gainControl(state, player);
    state.tp[player.team] = Math.min(TECHNIQUE.max, state.tp[player.team] + TECHNIQUE.gainTackle);
  } else {
    player.stumble = 0.6;
    state.ball.lastTouch = player.team;
    looseBall(state, 162, rng);
  }
  return true;
}

/** Context-sensitive technique for whoever holds `player`: shot, dash or slide. */
export function tryTechnique(state, player, rng, aimY = null) {
  const ball = state.ball;
  if (ball.owner === player) {
    const distGoal = distance(player.x, player.y, goalX(state, player.team), CENTRE_Y);
    if (distGoal < 624 && performSpecialShot(state, player, rng, aimY)) return true;
    return startDash(state, player);
  }
  if (ball.owner && ball.owner.team !== player.team) {
    return specialSlide(state, player, ball.owner, rng);
  }
  return false;
}

/** The outfield teammate of `player` most worth passing to: forward, open and reachable. */
function bestPassTarget(state, player) {
  const dir = attackDir(state, player.team);
  let best = null;
  let bestScore = -Infinity;
  for (const mate of state.players) {
    if (mate.team !== player.team || mate === player || mate.role === 'GK') continue;
    let nearestFoe = Infinity;
    for (const foe of state.players) {
      if (foe.team === player.team) continue;
      nearestFoe = Math.min(nearestFoe, distance(mate.x, mate.y, foe.x, foe.y));
    }
    const forward = (mate.x - player.x) * dir;
    const dist = distance(player.x, player.y, mate.x, mate.y);
    const score = forward * 1.4 + nearestFoe - dist * 0.45;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

function doPass(state, player, rng = null, through = false) {
  const target = bestPassTarget(state, player);
  if (!target) return;
  const lead = KICK.passLead;
  let tx = target.x + target.vx * lead;
  let ty = target.y + target.vy * lead;
  let speed = KICK.passSpeed;
  const dir = attackDir(state, player.team);
  const forwardGap = (target.x - player.x) * dir;
  // A through ball is struck into the space ahead of the runner, not to his feet:
  // the AI plays one sometimes; the human asks for one by holding PASS.
  const isThrough = through || (rng && forwardGap > 102 && rng() < 0.4);
  if (isThrough) {
    tx = target.x + dir * 119;
    ty = target.y + (CENTRE_Y - target.y) * 0.18;
    speed *= 1.18;
  }
  kickBall(state, player, tx, ty, speed, target);
  state.ball.through = isThrough ? 1 : 0;
}

/** The human's held-PASS through ball. */
export function doPassThrough(state, player) {
  doPass(state, player, null, true);
}

/**
 * The lob (WE ○): a lofted long ball. In the final third it is a cross swung toward
 * the penalty spot for the nearest attacker; anywhere else it is a long diagonal
 * switch of play, struck ahead of the most advanced teammate. While the ball is up
 * (ball.loft) outfielders cannot intercept it — only the keeper may come for it.
 */
export function doLob(state, player, rng) {
  const dir = attackDir(state, player.team);
  const gx = goalX(state, player.team);
  let tx;
  let ty;
  let receiver = null;
  if (Math.abs(gx - player.x) < LOB.crossRange) {
    tx = gx - dir * 133;
    ty = CENTRE_Y + (rng ? (rng() - 0.5) * 145 : 0);
    let bestD = Infinity;
    for (const p of state.players) {
      if (p.team !== player.team || p === player || p.role === 'GK') continue;
      const d = distance(p.x, p.y, tx, ty);
      if (d < bestD) {
        bestD = d;
        receiver = p;
      }
    }
  } else {
    let bestForward = -Infinity;
    for (const p of state.players) {
      if (p.team !== player.team || p === player || p.role === 'GK') continue;
      const forward = (p.x - player.x) * dir;
      if (forward > bestForward) {
        bestForward = forward;
        receiver = p;
      }
    }
    if (!receiver) return;
    tx = receiver.x + dir * 80;
    ty = receiver.y + receiver.vy * KICK.passLead;
  }
  kickBall(state, player, tx, ty, LOB.speed, receiver);
  state.ball.loft = LOB.loftSeconds;
}

/** Show a commentary line on the ticker for a few seconds of match time. */
function say(state, text, seconds = 3.4) {
  state.feed = text;
  state.feedUntil = state.time + seconds;
}

function doShoot(state, player, power, rng, aimY = null, err = 64) {
  state.stats.shots[player.team] += 1;
  const gx = goalX(state, player.team);
  const keeper = state.players.find((p) => p.team !== player.team && p.role === 'GK');
  let corner;
  if (aimY !== null && Math.abs(aimY) > 0.25) {
    // The human picks the corner: tilt up or down while charging to aim there.
    corner = CENTRE_Y + clamp(aimY, -1, 1) * GOAL.mouth * 0.44;
  } else {
    // Unaimed: pick the corner away from the keeper; AI shots carry a little error.
    corner = keeper && keeper.y > CENTRE_Y ? CENTRE_Y - GOAL.mouth * 0.27 : CENTRE_Y + GOAL.mouth * 0.27;
    if (rng) corner += (rng() - 0.5) * err;
  }
  const speed = KICK.shootSpeed * (KICK.shootMinPower + (1 - KICK.shootMinPower) * power);
  kickBall(state, player, gx, corner, speed, null);
}

function moveToward(state, player, tx, ty, dt, speedScale, sprintWanted, accelScale = 1) {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const len = Math.hypot(dx, dy);
  let speed = PLAYER.walkSpeed * speedScale;
  if (sprintWanted && player.stamina > 0.05 && len > 30) {
    speed = PLAYER.sprintSpeed * speedScale;
    player.stamina = Math.max(0, player.stamina - PLAYER.staminaDrain * dt);
  } else {
    player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegen * dt);
  }
  if (player.stumble > 0) speed *= 0.35;
  if (player.dashT > 0) speed *= TECHNIQUE.dashScale;
  let wantVx = 0;
  let wantVy = 0;
  if (len > 4) {
    wantVx = (dx / len) * Math.min(speed, len / Math.max(dt, 0.001));
    wantVy = (dy / len) * Math.min(speed, len / Math.max(dt, 0.001));
  }
  const blend = clamp(PLAYER.accel * accelScale * dt / Math.max(speed, 1), 0, 1);
  player.vx += (wantVx - player.vx) * blend;
  player.vy += (wantVy - player.vy) * blend;
  if (len > 4) player.face = Math.atan2(dy, dx);
}

function nearestOf(state, team, x, y, skip) {
  let best = null;
  let bestDist = Infinity;
  for (const p of state.players) {
    if (p.team !== team || p === skip || p.role === 'GK') continue;
    const d = distance(x, y, p.x, p.y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

function aiControlPlayer(state, player, dt, rng) {
  const ball = state.ball;
  const owner = ball.owner;
  player.thinkCd -= dt;

  if (player.role === 'GK') {
    aiKeeper(state, player, dt, rng);
    return;
  }

  const cfg = diffOf(state);
  const isFoe = player.team !== state.playerTeam && !state.demo; // difficulty governs the AI opponent
  const aiMul = isFoe ? cfg.aiSpeed : 1;

  // Anti-camping compliance: a man flagged as lingering in the opponent's box
  // (ball elsewhere) drops his usual job and drifts out past the box edge until
  // he is clear. The carrier is never flagged — with the ball at his feet in the
  // box, the ball is in the box and no timer runs.
  if (player.campExit) {
    const box = campBox(state, player.team);
    const exitX = attackDir(state, player.team) === 1 ? box.x0 - 44 : box.x1 + 44;
    moveToward(state, player, exitX, clamp(player.y, box.y0 + 12, box.y1 - 12), dt, 0.95 * aiMul, false);
    return;
  }

  if (owner === player) {
    // Dribbler: run at goal, veer from the closest marker, decide to pass or shoot.
    const gx = goalX(state, player.team);
    const foe = nearestOf(state, 1 - player.team, player.x, player.y, null);
    let ty = CENTRE_Y + (player.y - CENTRE_Y) * 0.55;
    if (foe && distance(player.x, player.y, foe.x, foe.y) < 130) {
      ty += player.y < foe.y ? -102 : 102;
    }
    const distGoal = distance(player.x, player.y, gx, CENTRE_Y);
    moveToward(state, player, gx, ty, dt, aiMul, distGoal > 290);
    if (player.thinkCd <= 0) {
      player.thinkCd = (0.22 + rng() * 0.25) * (isFoe ? cfg.thinkMul : 1);
      if (distGoal < 551 && state.tp[player.team] >= TECHNIQUE.shotCost && rng() < (isFoe ? cfg.techniqueChance : 0.12)) {
        performSpecialShot(state, player, rng);
      } else if (distGoal < 326) {
        // In range, but not an automatic shot: about half the decision ticks the
        // carrier keeps dribbling instead, which lets defenders close in and
        // cuts the goal volume. A shot taken with a marker on top of the carrier
        // is rushed and sprays wider.
        if (rng() < 0.45) {
          const foeDist = foe ? distance(player.x, player.y, foe.x, foe.y) : 999;
          const err = (isFoe ? cfg.shootErr : 64) * (foeDist < 87 ? 1.7 : 1);
          doShoot(state, player, 0.5 + rng() * 0.42, rng, null, err);
        }
      }
      else if (foe && distance(player.x, player.y, foe.x, foe.y) < 113 && rng() < 0.8) doPass(state, player, rng);
      else if (foe && distance(player.x, player.y, foe.x, foe.y) < 102 && state.tp[player.team] >= TECHNIQUE.dashCost && rng() < 0.22) {
        startDash(state, player);
      } else if (rng() < 0.16) doPass(state, player, rng);
    }
    return;
  }

  if (owner && owner.team === player.team) {
    // Support: hold formation shifted up, forwards stretch beyond the ball.
    const anchor = anchorFor(state, player);
    let tx = anchor.x;
    if (player.role === 'FW') tx += attackDir(state, player.team) * 61;
    moveToward(state, player, tx, anchor.y, dt, 0.82 * aiMul, false);
    return;
  }

  if (owner && owner.team !== player.team) {
    // Defend: the closest players press the carrier, everyone else falls back into
    // shape. A team chasing the game sends a third presser.
    const pressers = state.players
      .filter((p) => p.team === player.team && p.role !== 'GK')
      .sort((a, b) => distance(a.x, a.y, owner.x, owner.y) - distance(b.x, b.y, owner.x, owner.y));
    const pressCount = state.score[player.team] < state.score[owner.team] ? 3 : 2;
    if (pressers.indexOf(player) < pressCount && pressers.indexOf(player) >= 0) {
      moveToward(state, player, owner.x, owner.y, dt, aiMul, true);
      tryTackle(state, player, owner, rng);
    } else if (player.role === 'DF') {
      // Defenders drop goal-side of the carrier instead of holding a static line.
      const gx = ownGoalX(state, player.team);
      const tx = anchorFor(state, player).x * 0.55 + (owner.x + gx) / 2 * 0.45;
      const ty = anchorFor(state, player).y * 0.55 + owner.y * 0.45;
      moveToward(state, player, tx, ty, dt, 0.95 * aiMul, false);
    } else {
      const anchor = anchorFor(state, player);
      moveToward(state, player, anchor.x, anchor.y, dt, 0.9 * aiMul, false);
    }
    return;
  }

  // Loose ball: the receiver runs onto it, the closest chases, the rest hold shape.
  // A through ball is met deep in the space it was played into, not cut off early.
  if (ball.receiver === player) {
    const leadT = ball.through ? 0.3 : 0.22;
    moveToward(state, player, ball.x + ball.vx * leadT, ball.y + ball.vy * leadT, dt, aiMul, true);
    return;
  }
  const chaser = nearestOf(state, player.team, ball.x, ball.y, null);
  if (chaser === player) {
    moveToward(state, player, ball.x, ball.y, dt, aiMul, true);
  } else {
    const anchor = anchorFor(state, player);
    moveToward(state, player, anchor.x, anchor.y, dt, 0.85 * aiMul, false);
  }
}

/** True when the tackler is in the half-plane behind the way the carrier is facing. */
function isBehindCarrier(tackler, carrier) {
  const dx = tackler.x - carrier.x;
  const dy = tackler.y - carrier.y;
  const len = Math.hypot(dx, dy) || 1;
  return (dx / len) * Math.cos(carrier.face) + (dy / len) * Math.sin(carrier.face) < -0.2;
}

/** Whistle: a free kick to the fouled team at the spot, taken by the man who was fouled. */
function callFoul(state, tackler, carrier) {
  tackler.stumble = Math.max(tackler.stumble, 0.5);
  const team = carrier.team;
  const taker = carrier.role !== 'GK' ? carrier : nearestOf(state, team, carrier.x, carrier.y, null);
  const x = clamp(carrier.x, PITCH.x + 20, PITCH.x + PITCH.width - 20);
  const y = clamp(carrier.y, PITCH.y + 20, PITCH.y + PITCH.height - 20);
  setupRestart(state, 'freekick', team, taker, x, y, RESTART.freeKickPause);
  state.events.push(EVENT_WHISTLE);
  say(state, `Foul! Free kick to ${team === 0 ? 'Ember' : 'Wave'}.`);
}

/** The penalty box `team` attacks, as a rectangle (the box drawn on the pitch). */
function campBox(state, team) {
  const gx = goalX(state, team);
  const dir = attackDir(state, team);
  return {
    x0: dir === 1 ? gx - CAMP.boxDepth : gx,
    x1: dir === 1 ? gx : gx + CAMP.boxDepth,
    y0: CENTRE_Y - CAMP.boxHalfHeight,
    y1: CENTRE_Y + CAMP.boxHalfHeight,
  };
}

function inCampBox(x, y, box) {
  return x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1;
}

/** The anti-camping whistle: a free kick to the defending team at the spot. */
function callCamping(state, violator) {
  violator.campT = 0;
  violator.campExit = false;
  const defending = 1 - violator.team;
  const x = clamp(violator.x, PITCH.x + 20, PITCH.x + PITCH.width - 20);
  const y = clamp(violator.y, PITCH.y + 20, PITCH.y + PITCH.height - 20);
  const taker = nearestOf(state, defending, x, y, null);
  setupRestart(state, 'freekick', defending, taker, x, y, RESTART.freeKickPause);
  state.events.push(EVENT_WHISTLE);
  state.events.push(EVENT_CAMPING);
  state.campBanner = { until: state.time + TECHNIQUE.bannerSeconds };
  say(state, `Goal camping! Free kick to ${defending === 0 ? 'Ember' : 'Wave'}.`);
}

/**
 * Anti-camping timers, run once per open-play step on final positions. A timer
 * accrues only while an outfielder stands in the opponent's box AND the ball is
 * not in that same box; leaving the box, or the ball coming into it, clears it
 * at once. An AI player past CAMP.aiExitAt is flagged (campExit) and steered out
 * by aiControlPlayer, so in practice only the human's player can be whistled —
 * and only while he is really driving him: during a keeper hold the AI has the
 * whole team, the controlled man included, and steers him out like anyone else.
 */
function updateCamping(state, dt, keeperHold) {
  for (const p of state.players) {
    if (p.role === 'GK') {
      p.campT = 0;
      p.campExit = false;
      continue;
    }
    const box = campBox(state, p.team);
    if (!inCampBox(state.ball.x, state.ball.y, box) && inCampBox(p.x, p.y, box)) {
      p.campT += dt;
    } else {
      p.campT = 0;
    }
    p.campExit = p.campT > CAMP.aiExitAt;
  }
  const human = !state.demo && !keeperHold && state.controlled && state.controlled.team === state.playerTeam
    ? state.controlled
    : null;
  if (!human || human.role === 'GK') return;
  if (human.campT >= CAMP.limit) {
    callCamping(state, human);
  } else if (human.campT >= CAMP.limit - CAMP.warnRemaining && !state.campHintShown) {
    state.campHintShown = true;
    say(state, "Don't camp in the box!");
  }
}

function tryTackle(state, tackler, carrier, rng) {
  // The cooldown itself is counted down once per step in stepWorld, never in here:
  // counting it in both places (and letting a manual press pass a fake dt) let players
  // tackle far more often than PLAYER.tackleCooldown intends.
  if (tackler.tackleCd > 0) return;
  if (distance(tackler.x, tackler.y, carrier.x, carrier.y) > PLAYER.tackleRange) return;
  tackler.tackleCd = PLAYER.tackleCooldown;
  if (carrier.dashT > 0) return; // a Lightning Dash cannot be tackled, only chased
  if (rng() < 0.62) {
    gainControl(state, tackler);
    state.tp[tackler.team] = Math.min(TECHNIQUE.max, state.tp[tackler.team] + TECHNIQUE.gainTackle);
  } else if (carrier.role !== 'GK' && rng() < (isBehindCarrier(tackler, carrier) ? FOUL.fromBehind : FOUL.frontal)) {
    // A failed challenge through the back of the carrier is a foul more often than
    // not; the same challenge square in front of him is almost always play on.
    callFoul(state, tackler, carrier);
  } else {
    tackler.stumble = 0.45;
    state.ball.lastTouch = tackler.team;
    looseBall(state, 122, rng);
  }
}

/** The one resolution of a slide tackle, when the lunging player reaches the carrier. */
function resolveSlide(state, tackler, carrier, rng) {
  if (rng() < SLIDE.winChance) {
    gainControl(state, tackler);
    state.tp[tackler.team] = Math.min(TECHNIQUE.max, state.tp[tackler.team] + TECHNIQUE.gainTackle);
    say(state, 'What a slide tackle!');
  } else if (rng() < (isBehindCarrier(tackler, carrier) ? SLIDE.foulFromBehind : SLIDE.foulFrontal)) {
    callFoul(state, tackler, carrier);
  } else {
    tackler.stumble = SLIDE.recovery;
    state.ball.lastTouch = tackler.team;
    looseBall(state, 135, rng);
  }
}

function aiKeeper(state, keeper, dt, rng) {
  const ball = state.ball;
  const homeX = ownGoalX(state, keeper.team) === PITCH.x ? PITCH.x + GOAL.depth : PITCH.x + PITCH.width - GOAL.depth;

  if (ball.owner === keeper) {
    keeper.holdT = (keeper.holdT || 0) + dt;
    moveToward(state, keeper, homeX, CENTRE_Y + (keeper.y - CENTRE_Y) * 0.4, dt, 0.7, false);
    if (keeper.holdT > KEEPER.holdTime) {
      keeper.holdT = 0;
      const mate = nearestOf(state, keeper.team, CENTRE_X, keeper.y, null) || state.players.find((p) => p.team === keeper.team && p.slot === 3);
      const tx = mate ? mate.x : CENTRE_X;
      const ty = mate ? mate.y : CENTRE_Y;
      kickBall(state, keeper, tx, ty, KICK.clearSpeed, mate);
    }
    return;
  }
  keeper.holdT = 0;

  // The commanded rush (the human's WE △): while the command is held and an opponent
  // carries the ball, the player's keeper charges the carrier to cut the angle, then
  // settles back into his usual positioning when it ends. The command changes only
  // this keeper's target — control never moves to him and no other player reads it,
  // so the keeper-isolation rules are untouched.
  if (state.keeperRush && keeper.team === state.playerTeam && !state.demo
      && ball.owner && ball.owner.team !== keeper.team && ball.owner.role !== 'GK') {
    const carrier = ball.owner;
    moveToward(state, keeper, carrier.x, carrier.y, dt, (KEEPER.speed * KEEPER_RUSH.speedScale) / PLAYER.walkSpeed, true, 2.6);
    if (!keeper.rushLatch && distance(keeper.x, keeper.y, carrier.x, carrier.y) < KEEPER_RUSH.reach) {
      keeper.rushLatch = true; // one challenge per rush
      if (rng() < KEEPER_RUSH.winChance) {
        gainControl(state, keeper);
        say(state, 'The keeper rushes out and smothers it!');
      } else {
        keeper.stumble = 0.6;
        state.ball.lastTouch = keeper.team;
        looseBall(state, 203, rng);
      }
    }
    return;
  }
  keeper.rushLatch = false;

  // Read the shot, then dive. A fast ball toward goal starts a short reaction timer
  // (its length is set by the difficulty); when it expires the keeper commits to the
  // height the ball will cross his line at, at full dive speed, body stretched out.
  const towardGoal = (ownGoalX(state, keeper.team) === PITCH.x && ball.vx < -160) || (ownGoalX(state, keeper.team) !== PITCH.x && ball.vx > 160);
  const distBall = distance(keeper.x, keeper.y, ball.x, ball.y);
  const ballSpeed = Math.hypot(ball.vx, ball.vy);
  if (ball.owner || !towardGoal) keeper.reactT = -1;
  if (!ball.owner && towardGoal && ballSpeed > 675 && distBall < 682 && keeper.reactT < 0 && keeper.diveT <= 0) {
    keeper.reactT = keeper.team !== state.playerTeam && !state.demo ? diffOf(state).keeperReact : 0.12;
    const timeToLine = Math.abs((ownGoalX(state, keeper.team) - ball.x) / (ball.vx || 1));
    keeper.diveY = clamp(ball.y + ball.vy * timeToLine, CENTRE_Y - GOAL.mouth / 2 - 35, CENTRE_Y + GOAL.mouth / 2 + 35);
  }
  if (keeper.reactT >= 0) {
    keeper.reactT -= dt;
    if (keeper.reactT < 0) keeper.diveT = 0.5;
  }
  if (keeper.diveT > 0) {
    moveToward(state, keeper, keeper.x, keeper.diveY, dt, KEEPER.diveSpeed / PLAYER.walkSpeed, true, 3.6);
    return;
  }
  // A slower ball close in still gets a reflex dive.
  if (towardGoal && distBall < KEEPER.diveRange && !ball.owner) {
    const timeToLine = Math.abs((ownGoalX(state, keeper.team) - ball.x) / (ball.vx || 1));
    const meetY = clamp(ball.y + ball.vy * timeToLine, CENTRE_Y - GOAL.mouth / 2 - 29, CENTRE_Y + GOAL.mouth / 2 + 29);
    moveToward(state, keeper, keeper.x, meetY, dt, KEEPER.diveSpeed / PLAYER.walkSpeed, true, 3.4);
    return;
  }

  // Otherwise track the ball's height from just off the line.
  const targetY = clamp(ball.y, CENTRE_Y - GOAL.mouth / 2 - 38, CENTRE_Y + GOAL.mouth / 2 + 38);
  moveToward(state, keeper, homeX, targetY, dt, KEEPER.speed / PLAYER.walkSpeed, false, 2.2);
}

function humanControl(state, player, input, dt, rng) {
  const ball = state.ball;
  // A slide tackle in flight owns the player: a full-speed lunge on a fixed line,
  // no steering, and one resolution if he reaches the carrier.
  if (player.slideT > 0) {
    player.vx = Math.cos(player.slideDir) * SLIDE.speed;
    player.vy = Math.sin(player.slideDir) * SLIDE.speed;
    player.face = player.slideDir;
    const carrier = ball.owner;
    if (!player.slideResolved && carrier && carrier.team !== player.team && carrier.role !== 'GK'
        && distance(player.x, player.y, carrier.x, carrier.y) < SLIDE.reach) {
      player.slideResolved = true;
      resolveSlide(state, player, carrier, rng);
    }
    state.shootHeldBefore = input.shootHeld;
    return;
  }
  const mag = Math.hypot(input.x, input.y);
  if (mag > 0.01) {
    moveToward(state, player, player.x + input.x * 100, player.y + input.y * 100, dt, 1, input.sprint);
    player.face = Math.atan2(input.y, input.x);
  } else {
    player.vx *= 0.8;
    player.vy *= 0.8;
    player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegen * dt);
  }

  const aimY = mag > 0.01 ? input.y : null;
  if (input.specialPressed) tryTechnique(state, player, Math.random, aimY);
  if (ball.owner === player) {
    // LOB with the ball: a cross in the final third, a long switch of play elsewhere.
    if (input.lobPressed) {
      doLob(state, player, rng);
      state.shootCharge = 0;
      state.passHold = 0;
      state.passTap = false;
      state.shootHeldBefore = input.shootHeld;
      return;
    }
    if (input.shootHeld) {
      if (!state.shootHeldBefore) state.aimY = null; // a fresh charge starts unaimed
      state.shootCharge = Math.min(1, state.shootCharge + dt / KICK.shootChargeTime);
      if (aimY !== null) state.aimY = aimY; // the last tilt while charging is the aim
    } else if (state.shootHeldBefore && state.shootCharge > 0) {
      doShoot(state, player, state.shootCharge, undefined, state.aimY ?? null);
      state.shootCharge = 0;
      state.aimY = null;
    }
    // PASS is a choice now: tap for a pass to feet, hold and release for a through
    // ball into the space ahead of your runner. A tap shorter than one frame still
    // counts: the press flag remembers it when the held key is already gone.
    if (input.passPressed) state.passTap = true;
    if (input.passHeld) {
      state.passHold += dt;
      state.passTap = false;
    } else if (state.passHold > 0) {
      if (state.passHold >= PASS_HOLD_THROUGH) doPassThrough(state, player);
      else doPass(state, player);
      state.passHold = 0;
      state.passTap = false;
    } else if (state.passTap) {
      doPass(state, player);
      state.passTap = false;
    }
  } else {
    state.shootCharge = 0;
    state.passHold = 0;
    state.passTap = false;
    if (input.passPressed && ball.owner && ball.owner.team !== player.team) {
      tryTackle(state, player, ball.owner, Math.random);
    }
    // LOB without the ball is the slide tackle: a committed lunge at the carrier
    // with a longer reach than the standing tackle — and a longer recovery.
    if (input.lobPressed && ball.owner && ball.owner.team !== player.team && ball.owner.role !== 'GK'
        && player.tackleCd <= 0) {
      player.slideT = SLIDE.seconds;
      player.slideDir = Math.atan2(ball.owner.y - player.y, ball.owner.x - player.x);
      player.slideResolved = false;
      player.tackleCd = SLIDE.cooldown;
    }
  }
  state.shootHeldBefore = input.shootHeld;
}

function stepBall(state, dt, rng) {
  const ball = state.ball;
  if (ball.owner) {
    const o = ball.owner;
    // Sprinting knocks the ball further ahead: faster, but a heavier touch to steal.
    const ownerSpeed = Math.hypot(o.vx, o.vy);
    const offset = ownerSpeed > 265 && o.firstTouch <= 0 ? BALL.dribbleOffset + 8 : BALL.dribbleOffset;
    ball.x = o.x + Math.cos(o.face) * offset;
    ball.y = o.y + Math.sin(o.face) * offset;
    ball.vx = 0;
    ball.vy = 0;
    return;
  }
  ball.freeTimer = Math.max(0, ball.freeTimer - dt);
  ball.loft = Math.max(0, (ball.loft || 0) - dt);
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  // A through ball checks up in the space it was played into, so the runner can
  // actually reach it instead of chasing a ball that never slows down. A lofted
  // ball rides the air instead: it keeps most of its pace until it drops.
  const keep = Math.pow(ball.special > 0 ? 0.78 : ball.loft > 0 ? 0.8 : ball.through ? 0.14 : BALL.friction, dt);
  ball.vx *= keep;
  ball.vy *= keep;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > BALL.maxSpeed) {
    ball.vx = (ball.vx / speed) * BALL.maxSpeed;
    ball.vy = (ball.vy / speed) * BALL.maxSpeed;
  }

  // Over a sideline is out of play: a throw-in to the side that did not touch it last.
  if (ball.y < PITCH.y - 2 || ball.y > PITCH.y + PITCH.height + 2) {
    return throwIn(state, ball.y < PITCH.y ? PITCH.y : PITCH.y + PITCH.height);
  }

  // Posts: two hard points on each goal line.
  for (const gx of [PITCH.x, PITCH.x + PITCH.width]) {
    for (const py of [CENTRE_Y - GOAL.mouth / 2, CENTRE_Y + GOAL.mouth / 2]) {
      if (distance(ball.x, ball.y, gx, py) < BALL.radius + 4) {
        ball.vx = gx === PITCH.x ? Math.abs(ball.vx) * 0.8 : -Math.abs(ball.vx) * 0.8;
        ball.vy += (ball.y < py ? -81 : 81);
        state.events.push(EVENT_POST);
        say(state, 'Off the woodwork! So close!');
      }
    }
  }

  const inMouth = Math.abs(ball.y - CENTRE_Y) < GOAL.mouth / 2;
  if (ball.x < PITCH.x - 2) {
    if (inMouth) return onGoal(state, scorerAt(state, PITCH.x));
    return outOnGoalLine(state, PITCH.x);
  }
  if (ball.x > PITCH.x + PITCH.width + 2) {
    if (inMouth) return onGoal(state, scorerAt(state, PITCH.x + PITCH.width));
    return outOnGoalLine(state, PITCH.x + PITCH.width);
  }

  // Control: a slow loose ball is collected; a fast one deflects off outfield players.
  // A special (hissatsu) shot ignores outfield bodies entirely: only the keeper can stop
  // it, and only reliably with a technique of his own, the Aegis Palm.
  if (ball.freeTimer <= 0) {
    for (const p of state.players) {
      // A lofted ball sails over outfield heads: only the keeper may come for it
      // until it drops back to earth.
      if (ball.loft > 0.25 && p.role !== 'GK') continue;
      const d = distance(ball.x, ball.y, p.x, p.y);
      const reach = p.role === 'GK' ? KEEPER.reach : PLAYER.controlRange;
      if (d > reach + BALL.radius) continue;
      if (ball.special > 0) {
        if (p.role !== 'GK') continue;
        const roll = rng();
        if (state.tp[p.team] >= TECHNIQUE.godHandCost && roll < 0.72) {
          fireTechnique(state, p, 'keeper', TECHNIQUE.godHandCost);
          state.stats.saves[p.team] += 1;
          state.events.push(EVENT_GODSAVE);
          say(state, `AEGIS PALM! The ${p.team === 0 ? 'Ember' : 'Wave'} keeper stops the unstopppable!`);
          ball.special = 0;
          ball.lastTouch = p.team;
          ball.vx = -ball.vx * 0.45;
          ball.vy = (rng() - 0.5) * 702;
          ball.freeTimer = 0.3;
        } else if (roll < 0.2) {
          state.events.push(EVENT_SAVE);
          state.stats.saves[p.team] += 1;
          gainControl(state, p);
        }
        break;
      }
      const isReceiver = ball.receiver === p;
      // A proper first touch is a player-side gift: in a real match the human's team
      // cushions firm passes (and runs onto through balls), while the AI — and both
      // teams in the demo — live with the old, bouncier reception.
      const cushioned = isReceiver && !state.demo && p.team === state.playerTeam && (speed < 520 || ball.through);
      if (speed < 430 || p.role === 'GK' || cushioned) {
        if (p.role === 'GK' && speed >= 300) {
          state.events.push(EVENT_SAVE);
          state.stats.saves[p.team] += 1;
          // A genuinely hard shot is not always held: sometimes the keeper can
          // only parry it, pushing it wide toward the corner — which is where
          // corners and rebound scrambles come from.
          if (speed >= 700 && rng() < 0.35) {
            say(state, `Parried away by the ${p.team === 0 ? 'Ember' : 'Wave'} keeper!`);
            ball.lastTouch = p.team;
            ball.vx *= 0.3;
            ball.vy = (ball.y < CENTRE_Y ? -1 : 1) * (240 + rng() * 320);
            ball.loft = 0;
            ball.freeTimer = 0.2;
            break;
          }
          say(state, `What a save by the ${p.team === 0 ? 'Ember' : 'Wave'} keeper!`);
        }
        gainControl(state, p);
        break;
      }
      ball.vx = -ball.vx * 0.45 + (rng() - 0.5) * 162;
      ball.vy = -ball.vy * 0.45 + (rng() - 0.5) * 162;
      ball.lastTouch = p.team;
      ball.loft = 0;
      ball.freeTimer = 0.22;
      break;
    }
  }
  return undefined;
}

function goalKick(state, defendingTeam) {
  // The defending keeper restarts play with the ball in hand.
  const keeper = state.players.find((p) => p.team === defendingTeam && p.role === 'GK');
  state.ball.x = keeper.x;
  state.ball.y = keeper.y;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.special = 0;
  state.ball.owner = keeper;
  keeper.holdT = -0.4; // a beat longer before the punt
}

/**
 * Set up a set piece: play freezes on the 'restart' phase while the taker is placed
 * on the spot with the ball and every opponent is pushed back to a legal distance.
 * A human team's restart is handed to the human — the taker becomes the controlled
 * player (takers are outfielders by construction, so the keeper rules are safe).
 * AI takers play the restart themselves the moment play resumes (executeRestart).
 */
function setupRestart(state, type, team, taker, x, y, pause) {
  const ball = state.ball;
  state.phase = 'restart';
  state.phaseTimer = pause;
  state.restart = { type, team, taker };
  ball.x = x;
  ball.y = y;
  ball.vx = 0;
  ball.vy = 0;
  ball.receiver = null;
  ball.special = 0;
  ball.through = 0;
  ball.loft = 0;
  ball.freeTimer = 0;
  ball.owner = taker;
  if (taker) {
    taker.x = x;
    taker.y = y;
    taker.vx = 0;
    taker.vy = 0;
  }
  for (const p of state.players) {
    if (p.team === team) continue;
    const d = distance(p.x, p.y, x, y);
    if (d < RESTART.legalDistance) {
      const nx = d > 0.01 ? (p.x - x) / d : -attackDir(state, team);
      const ny = d > 0.01 ? (p.y - y) / d : 0;
      p.x = clamp(x + nx * (RESTART.legalDistance + 4), PITCH.x + PLAYER.radius, PITCH.x + PITCH.width - PLAYER.radius);
      p.y = clamp(y + ny * (RESTART.legalDistance + 4), PITCH.y + PLAYER.radius, PITCH.y + PITCH.height - PLAYER.radius);
      p.vx = 0;
      p.vy = 0;
    }
  }
  if (!state.demo && team === state.playerTeam && taker && taker.role !== 'GK') {
    state.controlled = taker;
  }
}

/** An AI taker plays his restart as play resumes: throw-ins are passed, corners are
 * swung into the box, free kicks are shot at goal in range and passed otherwise. */
function executeRestart(state, restart, rng) {
  const taker = restart.taker;
  if (!taker || state.ball.owner !== taker) return;
  if (restart.type === 'throwin') {
    doPass(state, taker, rng);
  } else if (restart.type === 'corner') {
    const dir = attackDir(state, taker.team);
    const gx = goalX(state, taker.team);
    const tx = gx - dir * 133;
    const ty = CENTRE_Y + (rng() - 0.5) * 145;
    let receiver = null;
    let bestD = Infinity;
    for (const p of state.players) {
      if (p.team !== taker.team || p === taker || p.role === 'GK') continue;
      const d = distance(p.x, p.y, tx, ty);
      if (d < bestD) {
        bestD = d;
        receiver = p;
      }
    }
    kickBall(state, taker, tx, ty, 891, receiver);
    state.ball.loft = 0.85;
    say(state, 'Swung into the box!');
  } else if (restart.type === 'freekick') {
    const distGoal = distance(taker.x, taker.y, goalX(state, taker.team), CENTRE_Y);
    if (distGoal < 580) doShoot(state, taker, 0.6 + rng() * 0.25, rng, null, 58);
    else doPass(state, taker, rng);
  }
}

/** Ball out over a sideline: a throw-in to the team that did not touch it last. */
function throwIn(state, lineY) {
  const ball = state.ball;
  const team = ball.lastTouch === null ? 0 : 1 - ball.lastTouch;
  const x = clamp(ball.x, PITCH.x + 35, PITCH.x + PITCH.width - 35);
  const y = lineY === PITCH.y ? PITCH.y + 6 : PITCH.y + PITCH.height - 6;
  const taker = nearestOf(state, team, x, y, null);
  setupRestart(state, 'throwin', team, taker, x, y, RESTART.throwInPause);
  say(state, `Throw-in to ${team === 0 ? 'Ember' : 'Wave'}.`);
}

/** Ball out over a goal line: a corner if a defender touched it last, else a goal kick. */
function outOnGoalLine(state, lineX) {
  const defending = goalOwnerAt(state, lineX);
  const attacking = scorerAt(state, lineX);
  if (state.ball.lastTouch === defending) return cornerKick(state, lineX, attacking);
  goalKick(state, defending);
  state.phase = 'restart';
  state.phaseTimer = RESTART.goalKickPause;
  state.restart = { type: 'goalkick', team: defending, taker: state.ball.owner };
  say(state, `Goal kick to ${defending === 0 ? 'Ember' : 'Wave'}.`);
  return undefined;
}

function cornerKick(state, lineX, attacking) {
  const ball = state.ball;
  const cx = lineX;
  const cy = ball.y < CENTRE_Y ? PITCH.y + 6 : PITCH.y + PITCH.height - 6;
  const taker = nearestOf(state, attacking, cx, cy, null);
  // Set-piece shape: two attackers take up positions in the box and the two nearest
  // defenders go goal-side of them, while everyone else keeps their distance.
  const boxX = lineX === PITCH.x ? PITCH.x + 128 : PITCH.x + PITCH.width - 128;
  const spots = [[boxX, CENTRE_Y - 49], [boxX, CENTRE_Y + 55]];
  const place = (p, sx, sy) => {
    if (distance(p.x, p.y, sx, sy) > 87) {
      p.x = sx;
      p.y = sy;
      p.vx = 0;
      p.vy = 0;
    }
  };
  state.players
    .filter((p) => p.team === attacking && p.role !== 'GK' && p !== taker)
    .sort((a, b) => distance(a.x, a.y, boxX, CENTRE_Y) - distance(b.x, b.y, boxX, CENTRE_Y))
    .slice(0, 2)
    .forEach((p, i) => place(p, spots[i][0], spots[i][1]));
  const towardGoal = lineX === PITCH.x ? -23 : 23;
  state.players
    .filter((p) => p.team !== attacking && p.role !== 'GK')
    .sort((a, b) => distance(a.x, a.y, boxX, CENTRE_Y) - distance(b.x, b.y, boxX, CENTRE_Y))
    .slice(0, 2)
    .forEach((p, i) => place(p, spots[i][0] + towardGoal, spots[i][1]));
  setupRestart(state, 'corner', attacking, taker, cx, cy, RESTART.cornerPause);
  say(state, `Corner to ${attacking === 0 ? 'Ember' : 'Wave'}!`);
}

/** The team attacking the goal on line `lineX` (who scores by putting the ball in it). */
function scorerAt(state, lineX) {
  return goalX(state, 0) === lineX ? 0 : 1;
}

/** The team defending the goal on line `lineX` (whose keeper restarts play). */
function goalOwnerAt(state, lineX) {
  return 1 - scorerAt(state, lineX);
}

function onGoal(state, scoringTeam) {
  state.score[scoringTeam] += 1;
  state.phase = 'goal';
  state.phaseTimer = MATCH.goalPause;
  state.lastScorerTeam = scoringTeam;
  state.events.push(EVENT_GOAL);
  say(state, `GOAL! ${scoringTeam === 0 ? 'Ember FC' : 'Wave FC'} find the net — ${state.score[0]}-${state.score[1]}!`, MATCH.goalPause);
  state.ball.vx *= 0.2;
  state.ball.vy *= 0.2;
  for (const p of state.players) {
    if (p.team === scoringTeam) p.celebrate = MATCH.goalPause;
  }
}

export function stepWorld(world, dt, input) {
  const state = world.state;
  const rng = world.rng;
  state.time += dt;

  // The tutorial borrows the world with the clock stopped and everyone else frozen.
  if (state.tutorial) state.phase = 'play';
  if (state.phase === 'kickoff' || state.phase === 'goal' || state.phase === 'halftime' || state.phase === 'fulltime' || state.phase === 'restart') {
    state.phaseTimer -= dt;
    for (const p of state.players) p.celebrate = Math.max(0, p.celebrate - dt);
    if (state.phaseTimer <= 0) {
      if (state.phase === 'goal') {
        state.kickoffTeam = 1 - (state.lastScorerTeam ?? 0);
        placeKickoff(state);
      } else if (state.phase === 'kickoff') {
        state.phase = 'play';
        state.events.push(EVENT_WHISTLE);
      } else if (state.phase === 'restart') {
        // The set piece is set: play resumes, and an AI taker plays his restart
        // himself (a human taker keeps the ball and plays it by hand).
        state.phase = 'play';
        state.events.push(EVENT_WHISTLE);
        const restart = state.restart;
        state.restart = null;
        if (restart && restart.type !== 'goalkick' && (state.demo || restart.team !== state.playerTeam)) {
          executeRestart(state, restart, rng);
        }
      } else if (state.phase === 'halftime') {
        state.half = 2;
        state.clock = 0;
        state.stoppage = 0;
        state.stoppageMin = 0;
        state.kickoffTeam = 1;
        placeKickoff(state);
      }
    }
    if (state.phase !== 'play') return;
  }

  if (!state.tutorial) state.clock += dt;
  if (state.ball.owner) {
    state.stats.possession[state.ball.owner.team] += dt;
    const team = state.ball.owner.team;
    state.tp[team] = Math.min(TECHNIQUE.max, state.tp[team] + TECHNIQUE.gainPossession * dt);
  }
  // Injury time, WE-style: when the clock first reaches the end of the half, the
  // board goes up (+1' or +2' on the display clock) and the half runs that much
  // longer before the whistle.
  const halfLen = state.halfSeconds || MATCH.halfSeconds;
  if (state.clock >= halfLen && state.stoppage <= 0) {
    const scale = 45 / halfLen;
    state.stoppageMin = 1 + Math.floor(rng() * 2);
    state.stoppage = state.stoppageMin / scale;
    say(state, `Stoppage time: +${state.stoppageMin} minute${state.stoppageMin > 1 ? 's' : ''}.`);
  }
  if (state.clock >= halfLen + state.stoppage) {
    if (state.half === 1) {
      state.phase = 'halftime';
      state.phaseTimer = MATCH.endPause;
      state.ball.owner = null;
      state.events.push(EVENT_WHISTLE);
    } else {
      state.phase = 'fulltime';
      state.phaseTimer = MATCH.endPause * 1000;
      state.ball.owner = null;
      state.events.push(EVENT_FULLTIME);
      state.events.push(EVENT_WHISTLE);
    }
    return;
  }

  // The human never drives their own goalkeeper: the player's keeper runs the same
  // aiKeeper as the CPU's, in open play and while holding the ball. Auto-switch
  // (gainControl) and manual switching (main.js) already skip the GK; this guard
  // enforces the invariant whatever set it — if control is ever sitting on the
  // keeper (or on the wrong team) as open play resumes, it moves to the nearest
  // outfield teammate to the ball.
  if (!state.demo && state.controlled && (state.controlled.role === 'GK' || state.controlled.team !== state.playerTeam)) {
    state.controlled = nearestOf(state, state.playerTeam, state.ball.x, state.ball.y, null) || state.controlled;
  }

  // Keeper possession is isolated: while the player's keeper holds the ball, no
  // outfield player answers the human's input — the whole team runs on AI (the
  // keeper included) until aiKeeper distributes upfield and the receiver takes
  // control. Any half-finished shot charge or pass hold is cleared, and the held
  // flags are synced, so nothing phantom fires when control comes back.
  const keeperHold = !state.demo && !state.tutorial
    && state.ball.owner !== null && state.ball.owner.role === 'GK' && state.ball.owner.team === state.playerTeam;
  // The keeper-rush command is read fresh each step; it steers only the player's
  // keeper (inside aiKeeper) and is meaningless in the demo.
  state.keeperRush = !state.demo && Boolean(input.keeperRush);
  if (keeperHold) {
    state.shootCharge = 0;
    state.passHold = 0;
    state.passTap = false;
    state.aimY = null;
    state.shootHeldBefore = input.shootHeld;
  }

  // Human input applies to the controlled player; everyone else is AI.
  for (const player of state.players) {
    player.tackleCd = Math.max(0, player.tackleCd - dt);
    player.stumble = Math.max(0, player.stumble - dt);
    player.dashT = Math.max(0, player.dashT - dt);
    player.slideT = Math.max(0, player.slideT - dt);
    player.firstTouch = Math.max(0, player.firstTouch - dt);
    player.diveT = Math.max(0, player.diveT - dt);
    player.celebrate = Math.max(0, player.celebrate - dt);
    // A foul called mid-loop sets up a restart on the spot: nobody else moves
    // this step, so the set piece is exactly where the whistle found it.
    if (state.phase !== 'play' && !state.tutorial) continue;
    const isHuman = !state.demo && !keeperHold && player === state.controlled && player.team === state.playerTeam;
    if (isHuman) humanControl(state, player, input, dt, rng);
    else if (!state.tutorial) aiControlPlayer(state, player, dt, rng);
  }
  if (state.phase !== 'play' && !state.tutorial) return;

  // Integrate players and keep them on the pitch and out of each other.
  for (const p of state.players) {
    p.x = clamp(p.x + p.vx * dt, PITCH.x + PLAYER.radius, PITCH.x + PITCH.width - PLAYER.radius);
    p.y = clamp(p.y + p.vy * dt, PITCH.y + PLAYER.radius, PITCH.y + PITCH.height - PLAYER.radius);
  }
  for (let i = 0; i < state.players.length; i += 1) {
    for (let j = i + 1; j < state.players.length; j += 1) {
      const a = state.players[i];
      const b = state.players[j];
      const d = distance(a.x, a.y, b.x, b.y);
      const min = PLAYER.radius * 2 - 2;
      if (d > 0.01 && d < min) {
        const push = ((min - d) / 2) * 0.8;
        const nx = (b.x - a.x) / d;
        const ny = (b.y - a.y) / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }

  // Anti-camping timers run on the final positions of the step, in open play
  // only (frozen phases returned above; the tutorial never accrues).
  if (!state.tutorial) {
    updateCamping(state, dt, keeperHold);
    if (state.phase !== 'play') return; // the camping whistle blew: the free kick is set
  }

  // A tackle from the AI carrier's closest marker when the human is not involved.
  stepBall(state, dt, rng);
}

/** Display clock text, e.g. "27:34", from the scaled match clock. */
export function clockText(state) {
  // The display scale follows the chosen match length, so every half still reads 45:00.
  const scale = 45 / (state.halfSeconds || MATCH.halfSeconds);
  // Injury time shows WE-style: the half's full minutes plus the board, "45:00 +2'".
  if (state.stoppageMin > 0 && state.clock > (state.halfSeconds || MATCH.halfSeconds)) {
    return `${String(state.half * 45).padStart(2, '0')}:00 +${state.stoppageMin}'`;
  }
  const shown = (state.half - 1) * 45 + state.clock * scale;
  const minutes = Math.floor(shown);
  const seconds = Math.floor((shown - minutes) * 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export { attackDir, CENTRE_X, CENTRE_Y };
