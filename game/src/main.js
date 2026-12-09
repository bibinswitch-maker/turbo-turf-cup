// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps, and the renderer paints what is there. Screens: title (over a live demo match),
// play, paused, and the full-time panel the world itself raises. Feedback follows the
// game-feel tiers: goals get trauma shake, a brief hit-stop and a crowd swell; posts clang;
// ordinary kicks just thump. ?shot=start|play|goal|end&seed=N stages a frozen scene for
// screenshots instead of starting the loop.

import { BEST_KEY, FIELD, MATCH_LENGTHS, PITCH, STEP, TECHNIQUE } from './config.js';
import { createInput, PRESS_CONFIRM, PRESS_DIFF1, PRESS_DIFF2, PRESS_DIFF3, PRESS_DOWN, PRESS_LEFT, PRESS_LOB, PRESS_PASS, PRESS_PAUSE, PRESS_RIGHT, PRESS_SPECIAL, PRESS_SWITCH, PRESS_TUTORIAL, PRESS_UP } from './input.js';
import { createWorld, stepWorld, applyMatchLength, attackDir, setPlayerTeam, CENTRE_X, CENTRE_Y, EVENT_DASH, EVENT_FULLTIME, EVENT_GOAL, EVENT_GODSAVE, EVENT_HISSATSU, EVENT_KICK, EVENT_POST, EVENT_SAVE, EVENT_WHISTLE } from './world.js';
import { drawWorld, updateCamera, cameraPunchIn, clampCameraCenter, createCamera, SCREEN_PLAY, SCREEN_SETUP, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? '1') || 1;

const world = createWorld(seed);
const input = createInput(window);
const audio = createAudio();
world.state.touchHints = window.matchMedia?.('(pointer: coarse)').matches ?? false;

// The rotate prompt's button: go fullscreen and lock landscape, MOBA-style (best effort —
// some browsers refuse the lock, and the CSS prompt simply returns if still portrait).
const fullscreenBtn = document.getElementById('btn-fullscreen');
if (fullscreenBtn) {
  fullscreenBtn.addEventListener('click', async () => {
    try {
      await document.documentElement.requestFullscreen();
      await screen.orientation.lock('landscape');
    } catch {
      // Fullscreen or the lock is unavailable here; landscape still works by hand.
    }
  });
}

// The JURUS touch button wears the TP meter: a conic fill that sweeps as TP charges and
// a gold pulse once a technique is affordable, like a MOBA skill icon.
const specialBtn = document.getElementById('btn-special');
let lastTpShown = -1;
function syncSpecialButton() {
  if (!specialBtn) return;
  const tp = world.state.demo ? TECHNIQUE.max : world.state.tp[world.state.playerTeam];
  if (Math.abs(tp - lastTpShown) < 0.5) return;
  lastTpShown = tp;
  const deg = Math.round((tp / TECHNIQUE.max) * 360);
  specialBtn.style.background = `conic-gradient(rgba(242,201,76,0.45) ${deg}deg, rgba(10,16,28,0.6) ${deg}deg)`;
  specialBtn.classList.toggle('ready', tp >= TECHNIQUE.dashCost);
}

let screen = SCREEN_TITLE;
let paused = false;
let trauma = 0;
let hitStop = 0;
let announcedScore = '';
let setupRow = 0; // 0 = team row, 1 = match-length row on the setup screen

// --- Broadcast camera: a WE-style follow camera (render.js holds the math): the
// view shows ~60% of the pitch width, tracks the ball with a lookahead, and
// clamps to the pitch; punch-ins on a technique, a goal or a big save zoom in
// on top of it and ease back. Purely presentational: the simulation never reads
// it, and no input is mapped through it (steering is key/stick direction only;
// pointer presses carry no position), so a transformed frame can never mis-map
// a control. It resets wherever the world resets. ---
let camera = createCamera();
function resetCamera() {
  camera = createCamera();
}
function punchIn(x, y, zoomMul, seconds) {
  cameraPunchIn(camera, x, y, zoomMul, seconds);
}

function fitCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

function draw() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0d1526';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const ox = (canvas.width - FIELD.width * scale) / 2;
  const oy = (canvas.height - FIELD.height * scale) / 2;
  ctx.setTransform(scale, 0, 0, scale, ox, oy);
  const shake = trauma * trauma * 14;
  const sx = (Math.random() * 2 - 1) * shake;
  const sy = (Math.random() * 2 - 1) * shake;
  drawWorld(ctx, world.state, screen, sx, sy, camera, setupRow);
  if (paused) {
    ctx.fillStyle = 'rgba(6,10,18,0.55)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = '#f4f7fb';
    ctx.font = '800 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', FIELD.width / 2, FIELD.height / 2);
  }
  void dpr;
}

function reactToEvents() {
  const state = world.state;
  for (const event of state.events) {
    if (event === EVENT_GOAL) {
      trauma = Math.min(1, trauma + 0.85);
      hitStop = 0.09;
      audio.cheer(true);
      // Punch in on the scorer through the celebration, then ease back for kickoff.
      const scorer = state.players
        .filter((p) => p.team === state.lastScorerTeam && p.celebrate > 0)
        .sort((a, b) => Math.hypot(a.x - state.ball.x, a.y - state.ball.y) - Math.hypot(b.x - state.ball.x, b.y - state.ball.y))[0];
      if (scorer) punchIn(scorer.x, scorer.y, 1.45, 1.5);
    } else if (event === EVENT_POST) {
      trauma = Math.min(1, trauma + 0.3);
      audio.post();
    } else if (event === EVENT_HISSATSU) {
      trauma = Math.min(1, trauma + 0.65);
      hitStop = 0.12;
      audio.technique();
      // The shot has only just left the boot, so the ball is still at the shooter.
      punchIn(state.ball.x, state.ball.y, 1.35, 1.2);
    } else if (event === EVENT_DASH) {
      audio.zap();
    } else if (event === EVENT_GODSAVE) {
      trauma = Math.min(1, trauma + 0.5);
      hitStop = 0.1;
      audio.technique();
      audio.cheer(false);
      const keeper = state.players.find((p) => p.role === 'GK' && Math.hypot(p.x - state.ball.x, p.y - state.ball.y) < 377);
      if (keeper) punchIn(keeper.x, keeper.y, 1.45, 1.3);
    } else if (event === EVENT_SAVE) {
      audio.groan();
      const keeper = state.players.find((p) => p.role === 'GK' && Math.hypot(p.x - state.ball.x, p.y - state.ball.y) < 377);
      if (keeper) punchIn(keeper.x, keeper.y, 1.45, 1.2);
    } else if (event === EVENT_KICK) {
      audio.kick(0.5);
    } else if (event === EVENT_WHISTLE) {
      audio.whistle(1);
    } else if (event === EVENT_FULLTIME) {
      audio.whistle(3);
      audio.cheer(true);
      saveBest();
    }
  }
  state.events.length = 0;
  const line = `Ember ${state.score[0]}, Wave ${state.score[1]}`;
  if (line !== announcedScore) {
    announcedScore = line;
    if (status) status.textContent = `Score: ${line}. Half ${state.half}.`;
  }
}

function saveBest() {
  try {
    const state = world.state;
    const prev = localStorage.getItem(BEST_KEY);
    const margin = state.score[state.playerTeam] - state.score[1 - state.playerTeam];
    if (!prev || margin > Number(prev)) localStorage.setItem(BEST_KEY, String(margin));
  } catch {
    // Private mode or no storage: the cup is its own reward.
  }
}

// --- The interactive tutorial: five short lessons on a frozen pitch, then the match. ---
function giveBallToControlled() {
  const s = world.state;
  s.ball.owner = s.controlled;
  s.ball.receiver = null;
  s.ball.special = 0;
  s.ball.vx = 0;
  s.ball.vy = 0;
}

function setTutStep(n) {
  const s = world.state;
  const t = s.tutorial;
  if (!t) return;
  t.step = n;
  const touch = s.touchHints;
  if (n === 0) {
    t.text = `PRACTICE 1/5 — ${touch ? 'Move the stick' : 'Move with WASD or the arrow keys'} to the gold ring`;
    t.target = { x: CENTRE_X + 218, y: CENTRE_Y + 174 };
  } else if (n === 1) {
    t.text = `PRACTICE 2/5 — SPRINT (${touch ? 'SPRINT button' : 'hold SHIFT'}) to the next ring`;
    t.target = { x: CENTRE_X + 557, y: CENTRE_Y - 165 };
  } else if (n === 2) {
    // A clean passing lane for the lesson, wherever the sprint lesson ended.
    const c = s.controlled;
    c.x = CENTRE_X + 60;
    c.y = CENTRE_Y - 60;
    c.vx = 0;
    c.vy = 0;
    giveBallToControlled();
    t.ownerBefore = s.ball.owner;
    t.text = `PRACTICE 3/5 — PASS: tap ${touch ? 'PASS' : 'X'} for a pass, HOLD it for a through ball`;
    t.target = null;
  } else if (n === 3) {
    const c = s.controlled;
    // In front of the goal the player's team actually attacks (left for Wave in half 1).
    c.x = attackDir(s, s.playerTeam) === 1 ? PITCH.x + PITCH.width - 363 : PITCH.x + 363;
    c.y = CENTRE_Y + 30;
    c.vx = 0;
    c.vy = 0;
    giveBallToControlled();
    t.shotsBefore = s.stats.shots[s.playerTeam];
    t.scoreBefore = s.score[s.playerTeam];
    t.text = `PRACTICE 4/5 — SHOOT: hold ${touch ? 'SHOOT' : 'SPACE'} to charge, tilt to aim, release!`;
    t.target = null;
  } else if (n === 4) {
    giveBallToControlled();
    s.tp[s.playerTeam] = TECHNIQUE.max;
    t.text = `PRACTICE 5/5 — SPECIAL: press ${touch ? 'the gold SPECIAL button' : 'E'} to unleash a technique!`;
    t.target = null;
  } else {
    t.text = 'PRACTICE COMPLETE! Press ENTER to kick off your first match';
    t.target = null;
  }
}

function startTutorial() {
  world.reset();
  resetCamera();
  const s = world.state;
  s.demo = false;
  s.tutorial = { step: 0, text: '', target: null };
  s.phase = 'play';
  screen = SCREEN_PLAY;
  paused = false;
  setTutStep(0);
  audio.unlock();
}

function updateTutorial() {
  const s = world.state;
  const t = s.tutorial;
  if (!t) return;
  const c = s.controlled;
  // The frozen keeper never keeps the ball for long in practice.
  if (s.ball.owner && s.ball.owner.team !== s.playerTeam) giveBallToControlled();
  if ((t.step === 0 || t.step === 1) && t.target) {
    if (Math.hypot(c.x - t.target.x, c.y - t.target.y) < 61) setTutStep(t.step + 1);
  } else if (t.step === 2) {
    if (s.ball.owner && s.ball.owner.team === s.playerTeam && s.ball.owner !== t.ownerBefore) setTutStep(3);
  } else if (t.step === 3) {
    if (s.score[s.playerTeam] > t.scoreBefore || s.stats.shots[s.playerTeam] > t.shotsBefore) setTutStep(4);
  } else if (t.step === 4) {
    if (c.dashT > 0 || s.technique) setTutStep(5);
  }
}

function switchPlayer() {
  const state = world.state;
  // Switch to whoever can reach the ball first: for a loose ball, aim at where it is
  // rolling to, not where it is now.
  const tx = state.ball.x + (state.ball.owner ? 0 : state.ball.vx * 0.35);
  const ty = state.ball.y + (state.ball.owner ? 0 : state.ball.vy * 0.35);
  let best = null;
  let bestDist = Infinity;
  for (const p of state.players) {
    if (p.team !== state.playerTeam || p.role === 'GK' || p === state.controlled) continue;
    const d = Math.hypot(p.x - tx, p.y - ty);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  if (best) state.controlled = best;
}

const shotName = params.get('shot');
if (shotName !== null) {
  const staged = stageShot(shotName, world);
  screen = staged.screen;
  // Frame the staged action: snap the broadcast camera onto the ball.
  const snap = clampCameraCenter(world.state.ball.x, world.state.ball.y, camera.zoom);
  camera.x = snap.x;
  camera.y = snap.y;
  camera.tx = snap.x;
  camera.ty = snap.y;
  draw();
  // Keep the staged frame painted (frozen world, live crowd shimmer is in state.time,
  // which no longer advances, so the frame is stable for the screenshot).
  setInterval(draw, 500);
} else {
  world.state.demo = true; // the title screen plays a demo match behind the panel
  let last = performance.now();
  let accumulator = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let elapsed = (now - last) / 1000;
    last = now;
    if (elapsed > 0.25) elapsed = 0.25;
    trauma = Math.max(0, trauma - elapsed * 1.6);

    let presses = input.takePresses();
    if (presses & PRESS_PAUSE) {
      if (world.state.tutorial) {
        // Pause leaves practice and returns to the title screen.
        world.state.tutorial = null;
        world.reset();
        resetCamera();
        world.state.demo = true;
        screen = SCREEN_TITLE;
      } else if (screen === SCREEN_PLAY) paused = !paused;
    }
    if (screen === SCREEN_TITLE) {
      if (presses & PRESS_DIFF1) world.state.diff = 'rookie';
      if (presses & PRESS_DIFF2) world.state.diff = 'pro';
      if (presses & PRESS_DIFF3) world.state.diff = 'legend';
      if (presses & PRESS_SPECIAL) {
        // JURUS on the title cycles the difficulty (and must not also kick off).
        const order = ['rookie', 'pro', 'legend'];
        world.state.diff = order[(order.indexOf(world.state.diff) + 1) % order.length];
        presses &= ~PRESS_CONFIRM;
      }
      if (presses & PRESS_TUTORIAL) startTutorial();
      else if ((presses & PRESS_SWITCH) && screen === SCREEN_TITLE && !world.state.tutorial) startTutorial();
    }
    if (screen === SCREEN_SETUP) {
      const state = world.state;
      if (presses & PRESS_DIFF1) state.diff = 'rookie';
      if (presses & PRESS_DIFF2) state.diff = 'pro';
      if (presses & PRESS_DIFF3) state.diff = 'legend';
      if (presses & (PRESS_UP | PRESS_DOWN)) setupRow = setupRow === 0 ? 1 : 0;
      const lengthKeys = Object.keys(MATCH_LENGTHS);
      const cycleLength = (delta) => {
        const next = lengthKeys[(lengthKeys.indexOf(state.matchLength) + delta + lengthKeys.length) % lengthKeys.length];
        applyMatchLength(state, next);
      };
      if (presses & PRESS_LEFT) {
        if (setupRow === 0) setPlayerTeam(state, 1 - state.playerTeam);
        else cycleLength(-1);
      }
      if (presses & PRESS_RIGHT) {
        if (setupRow === 0) setPlayerTeam(state, 1 - state.playerTeam);
        else cycleLength(1);
      }
      if (presses & PRESS_SPECIAL) {
        // Touch shortcut: SPECIAL flips the team (and must not also kick off —
        // the touch SPECIAL button queues CONFIRM alongside SPECIAL).
        setPlayerTeam(state, 1 - state.playerTeam);
        presses &= ~PRESS_CONFIRM;
      }
      if (presses & PRESS_SWITCH) cycleLength(1); // touch shortcut: SWITCH cycles the length
    }
    if (presses & PRESS_CONFIRM) {
      audio.unlock();
      if (world.state.tutorial && world.state.tutorial.step >= 5) {
        world.state.tutorial = null;
        world.reset();
        resetCamera();
        world.state.demo = false;
        screen = SCREEN_PLAY;
        audio.whistle(1);
      } else if (screen === SCREEN_TITLE) {
        // Title -> setup: pick a team and a match length before kickoff.
        setupRow = 0;
        screen = SCREEN_SETUP;
      } else if (screen === SCREEN_SETUP) {
        screen = SCREEN_PLAY;
        world.reset();
        resetCamera();
        world.state.demo = false;
        audio.whistle(1);
      } else if (world.state.phase === 'fulltime') {
        // Rematch goes through setup too, over a fresh demo behind the panel.
        world.reset();
        resetCamera();
        world.state.demo = true;
        setupRow = 0;
        screen = SCREEN_SETUP;
      }
    }
    if (paused) {
      draw();
      syncSpecialButton();
      return;
    }
    if (hitStop > 0) {
      hitStop -= elapsed;
      draw();
      return;
    }

    const held = input.read();
    const stepInput = {
      x: held.x,
      y: held.y,
      sprint: held.sprint,
      shootHeld: held.shootHeld,
      passHeld: held.passHeld,
      passPressed: Boolean(presses & PRESS_PASS),
      specialPressed: Boolean(presses & PRESS_SPECIAL),
      lobPressed: Boolean(presses & PRESS_LOB),
      keeperRush: held.keeperRush,
    };
    if ((presses & PRESS_SWITCH) && screen === SCREEN_PLAY && !world.state.tutorial) switchPlayer();

    accumulator += elapsed;
    let firstStep = true;
    while (accumulator >= STEP) {
      accumulator -= STEP;
      // One-shot presses belong to the first step of the frame only.
      stepWorld(world, STEP, firstStep ? stepInput : { ...stepInput, passPressed: false, specialPressed: false, lobPressed: false });
      firstStep = false;
      reactToEvents();
      if ((screen === SCREEN_TITLE || screen === SCREEN_SETUP) && world.state.phase === 'fulltime') {
        world.reset();
        resetCamera();
        world.state.demo = true;
      }
    }
    updateTutorial();
    updateCamera(camera, world.state, elapsed);
    draw();
    syncSpecialButton();
  }
  requestAnimationFrame(frame);
}
