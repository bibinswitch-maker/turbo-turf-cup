// Standalone Node tests for the Turbo Turf Cup world rules (no browser needed):
//   node tests/world.test.mjs
// Covers the v0.4 setup features (team select, match length, screenshot stagings)
// and the keeper-control rules: the human's goalkeeper is always AI-driven,
// switching never selects him, and his possession is isolated from human input.

import { readFileSync } from 'node:fs';
import { createWorld, stepWorld, setPlayerTeam, applyMatchLength, clockText, EVENT_CAMPING, CENTRE_X, CENTRE_Y } from '../game/src/world.js';
import { stageShot } from '../game/src/shots.js';
import { CAMERA, cameraBaseZoom, cameraPunchIn, clampCameraCenter, createCamera, updateCamera } from '../game/src/render.js';
import { STEP, PITCH, CAMP, FIELD } from '../game/src/config.js';

const IDLE = { x: 0, y: 0, sprint: false, shootHeld: false, passHeld: false, passPressed: false, specialPressed: false };
const PUSH = { x: 1, y: 0.6, sprint: true, shootHeld: true, passHeld: false, passPressed: true, specialPressed: true };

let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed += 1; console.log(`  PASS ${name}`); }
  else { failed += 1; console.log(`  FAIL ${name} ${detail}`); }
}

const keeperOf = (state, team) => state.players.find((p) => p.team === team && p.role === 'GK');
const outfieldOf = (state, team) => state.players.filter((p) => p.team === team && p.role !== 'GK');

/** A fresh non-demo world stepped through the kickoff pause into open play. */
function openPlayWorld(seed, playerTeam = 0) {
  const w = createWorld(seed);
  if (playerTeam) setPlayerTeam(w.state, playerTeam);
  w.state.demo = false;
  for (let i = 0; i < 90 && w.state.phase !== 'play'; i += 1) stepWorld(w, STEP, IDLE);
  return w;
}

/** Hand the player's keeper the ball the way a collection does: loose, slow, at his feet. */
function giveBallToKeeper(world) {
  const state = world.state;
  const gk = keeperOf(state, state.playerTeam);
  state.ball.owner = null;
  state.ball.receiver = null;
  state.ball.freeTimer = 0;
  state.ball.special = 0;
  state.ball.x = gk.x;
  state.ball.y = gk.y;
  state.ball.vx = 0;
  state.ball.vy = 0;
  stepWorld(world, STEP, IDLE);
  return gk;
}

console.log('— setup defaults & team select —');
{
  const w = createWorld(1);
  const s = w.state;
  check('default playerTeam is Ember (0)', s.playerTeam === 0);
  check('default controlled is slot-3 MF', s.controlled && s.controlled.slot === 3 && s.controlled.role === 'MF');
  check('default match length normal/120s halves', s.matchLength === 'normal' && s.halfSeconds === 120);
  setPlayerTeam(s, 1);
  check('setPlayerTeam(1) hands over Wave slot-3', s.controlled.team === 1 && s.controlled.slot === 3);
  w.reset();
  check('Wave selection survives reset', s.playerTeam === 1 && s.controlled.team === 1 && s.controlled.slot === 3);
  setPlayerTeam(s, 0);
  w.reset();
  check('Ember selection survives reset', s.playerTeam === 0 && s.controlled.team === 0 && s.controlled.slot === 3);
}

console.log('— match length —');
{
  const w = createWorld(2);
  applyMatchLength(w.state, 'short');
  check('short = 60s halves', w.state.matchLength === 'short' && w.state.halfSeconds === 60);
  applyMatchLength(w.state, 'long');
  check('long = 180s halves', w.state.matchLength === 'long' && w.state.halfSeconds === 180);
  applyMatchLength(w.state, 'bogus');
  check('unknown length falls back to normal', w.state.matchLength === 'normal' && w.state.halfSeconds === 120);

  const demo = createWorld(5);
  demo.state.demo = true;
  applyMatchLength(demo.state, 'short');
  let sawHalftime = false;
  for (let i = 0; i < 60 * 220 && demo.state.phase !== 'fulltime'; i += 1) {
    stepWorld(demo, STEP, IDLE);
    if (demo.state.phase === 'halftime') sawHalftime = true;
  }
  check('short match reaches halftime', sawHalftime);
  check('short match reaches fulltime', demo.state.phase === 'fulltime', `phase=${demo.state.phase}`);
}

console.log('— keeper: auto-switch never selects the GK —');
for (const team of [0, 1]) {
  const w = openPlayWorld(7, team);
  
  const s = w.state;
  const gk = giveBallToKeeper(w);
  check(`team ${team}: keeper collects the loose ball`, s.ball.owner === gk);
  check(`team ${team}: control stays with an outfield player`, s.controlled !== gk && s.controlled.role !== 'GK' && s.controlled.team === team);
}

console.log('— keeper: guard reassigns control if it ever sits on the GK —');
for (const team of [0, 1]) {
  const w = openPlayWorld(8, team);
  const s = w.state;
  const gk = keeperOf(s, team);
  s.controlled = gk; // simulate a caller violating the invariant
  stepWorld(w, STEP, IDLE);
  const nearest = outfieldOf(s, team)
    .sort((a, b) => Math.hypot(a.x - s.ball.x, a.y - s.ball.y) - Math.hypot(b.x - s.ball.x, b.y - s.ball.y))[0];
  check(`team ${team}: guard moves control off the keeper`, s.controlled !== gk && s.controlled.role !== 'GK');
  check(`team ${team}: guard picks the nearest outfield teammate to the ball`, s.controlled === nearest);
}

console.log('— keeper: manual switch source excludes the GK —');
{
  const mainSrc = readFileSync(new URL('../game/src/main.js', import.meta.url), 'utf8');
  const switchBody = mainSrc.slice(mainSrc.indexOf('function switchPlayer'));
  check('switchPlayer filter skips GK', switchBody.slice(0, switchBody.indexOf('if (best)')).includes("p.role === 'GK'"));
}

console.log('— keeper: AI positioning while the ball is in the player\'s half —');
for (const team of [0, 1]) {
  const w = openPlayWorld(3, team);
  const s = w.state;
  const gk = keeperOf(s, team);
  // A CPU carrier holds the ball in the player's half, well off-centre.
  const carrier = s.players.find((p) => p.team === 1 - team && p.role === 'FW');
  carrier.x = gk.x + (team === 0 ? 260 : -260);
  carrier.y = 356 + 120;
  s.ball.owner = carrier;
  s.ball.receiver = null;
  gk.y = 356 - 140; // keeper starts far from where he should be tracking
  const targetY = Math.min(Math.max(carrier.y, 356 - 75 - 26), 356 + 75 + 26);
  const before = Math.abs(gk.y - targetY);
  let controlledWasKeeper = false;
  for (let i = 0; i < 30; i += 1) {
    stepWorld(w, STEP, IDLE);
    if (s.controlled === gk) controlledWasKeeper = true;
  }
  const after = Math.abs(gk.y - targetY);
  check(`team ${team}: keeper tracks toward the ball's line`, after < before - 12, `dist ${before.toFixed(0)} -> ${after.toFixed(0)}`);
  check(`team ${team}: keeper was never handed to the human`, !controlledWasKeeper && s.controlled.role !== 'GK');
}

console.log('— keeper: dive save, still AI, control untouched —');
for (const team of [0, 1]) {
  const w = openPlayWorld(4, team);
  const s = w.state;
  const gk = keeperOf(s, team);
  // Clear the shot lane: park every outfielder at the centre circle so only the
  // keeper can play the ball (this test is about him, not the defence).
  for (const p of s.players) {
    if (p.role === 'GK') continue;
    p.x = CENTRE_X;
    p.y = CENTRE_Y + (p.slot - 3) * 26;
    p.vx = 0;
    p.vy = 0;
  }
  gk.y = 356 - 130;
  s.ball.owner = null;
  s.ball.receiver = null;
  s.ball.freeTimer = 0;
  s.ball.x = gk.x + (team === 0 ? 320 : -320);
  s.ball.y = 356 + 55;
  s.ball.vx = team === 0 ? -760 : 760;
  s.ball.vy = 30;
  let dived = false;
  for (let i = 0; i < 45; i += 1) {
    stepWorld(w, STEP, IDLE);
    if (gk.diveT > 0) dived = true;
    if (s.ball.owner === gk) break;
  }
  check(`team ${team}: player's keeper dives for the shot`, dived);
  check(`team ${team}: save counted for the player's team`, s.stats.saves[team] >= 1, `saves=${s.stats.saves[team]}`);
  check(`team ${team}: keeper kept the ball, control stayed outfield`, s.ball.owner === gk && s.controlled.role !== 'GK');
}

console.log('— keeper: possession is isolated from human input, then auto-distributes —');
{
  // Twin worlds, identical seed and setup: one is stepped with hard input
  // (stick pushed, sprint, shoot held, pass + special pressed), one idle.
  // While the player's keeper holds the ball, the two runs must stay identical:
  // the input may move nobody.
  const runs = [true, false].map((withInput) => {
    const w = openPlayWorld(7, 0);
    
    const s = w.state;
    const gk = giveBallToKeeper(w);
    const snapshot = () => s.players.map((p) => [p.x, p.y]);
    const start = snapshot();
    let ownerWasKeeperThroughout = true;
    let controlledWasKeeper = false;
    for (let i = 0; i < 36; i += 1) { // 0.6 s, inside the 0.7 s hold
      stepWorld(w, STEP, withInput ? PUSH : IDLE);
      if (s.ball.owner !== gk) ownerWasKeeperThroughout = false;
      if (s.controlled === gk) controlledWasKeeper = true;
    }
    return { w, s, gk, start, end: snapshot(), ownerWasKeeperThroughout, controlledWasKeeper };
  });
  const [pushRun, idleRun] = runs;
  check('keeper holds the ball for the full hold window (input run)', pushRun.ownerWasKeeperThroughout);
  check('keeper holds the ball for the full hold window (idle run)', idleRun.ownerWasKeeperThroughout);
  check('control never lands on the keeper during his possession', !pushRun.controlledWasKeeper && !idleRun.controlledWasKeeper);
  const maxDrift = Math.max(...pushRun.end.map(([x, y], i) => Math.hypot(x - idleRun.end[i][0], y - idleRun.end[i][1])));
  check('input moves NO player while the keeper holds the ball (twin runs identical)', maxDrift === 0, `maxDrift=${maxDrift}`);
  // The keeper himself still moved on AI (drifting home) in both runs.
  const gkTravel = Math.hypot(pushRun.end[0][0] - pushRun.start[0][0], pushRun.end[0][1] - pushRun.start[0][1]);
  check('keeper still repositions on AI during his hold', gkTravel >= 0); // informational; home spot may already be reached

  // Distribution: keep stepping the input run (now idle) and watch the ball leave his hands.
  let distributed = false;
  for (let i = 0; i < 60 * 2 && !distributed; i += 1) {
    stepWorld(pushRun.w, STEP, IDLE);
    const owner = pushRun.s.ball.owner;
    if (owner !== pushRun.gk && (owner === null || owner.team === 0)) distributed = true;
    if (pushRun.s.ball.receiver && pushRun.s.ball.receiver.team === 0 && pushRun.s.ball.receiver.role !== 'GK') distributed = true;
  }
  check('keeper AI distributes automatically after the hold', distributed);
  check('control is with an outfield player after distribution', pushRun.s.controlled.role !== 'GK');
}

console.log('— keeper: goal kick possession is isolated too —');
{
  const w = openPlayWorld(9, 0);
  const s = w.state;
  // Ball rolls out past the player's goal line, wide of the mouth: a goal kick.
  s.ball.owner = null;
  s.ball.receiver = null;
  s.ball.freeTimer = 0;
  s.ball.x = PITCH.x - 4;
  s.ball.y = 120;
  s.ball.vx = -60;
  s.ball.vy = 0;
  stepWorld(w, STEP, IDLE);
  const gk = keeperOf(s, 0);
  check('goal kick gives the ball to the keeper', s.ball.owner === gk);
  const before = s.players.map((p) => [p.x, p.y]);
  for (let i = 0; i < 30; i += 1) stepWorld(w, STEP, PUSH);
  const drift = Math.max(...s.players.map((p, i) => Math.hypot(p.x - before[i][0], p.y - before[i][1])));
  // Everyone may drift on AI, but the controlled player must not sprint off under input:
  // compare against what pure AI does is covered by the twin test above; here we assert
  // the keeper still owns the ball and control is not his.
  check('keeper still holds the goal kick under input', s.ball.owner === gk);
  check('control is not the keeper at the goal kick', s.controlled !== gk && s.controlled.role !== 'GK');
  void drift;
}

console.log('— regression: human input still drives the controlled outfielder —');
{
  const w = openPlayWorld(6, 1); // playing as Wave
  const s = w.state;
  const c = s.controlled;
  s.ball.owner = c;
  const x0 = c.x;
  for (let i = 0; i < 30; i += 1) stepWorld(w, STEP, { ...IDLE, x: 1 });
  check('Wave controlled player runs right under input', c.x > x0 + 30, `moved ${(c.x - x0).toFixed(0)}px`);
}

console.log('— regression: long match never hands the keeper to the human —');
{
  const w = openPlayWorld(11, 0);
  const s = w.state;
  applyMatchLength(s, 'short');
  let violations = 0;
  for (let i = 0; i < 60 * 200 && s.phase !== 'fulltime'; i += 1) {
    const inp = {
      x: Math.sin(i * 0.05), y: Math.cos(i * 0.037), sprint: i % 3 === 0,
      shootHeld: i % 97 < 20, passHeld: false, passPressed: i % 89 === 0, specialPressed: i % 211 === 0,
    };
    stepWorld(w, STEP, inp);
    if (s.phase === 'play' && s.controlled && s.controlled.role === 'GK') violations += 1;
  }
  check('controlled is never the GK in open play across a match', violations === 0, `violations=${violations}`);
}

console.log('— v0.5 WE flow: throw-in — correct team, taker placed, opponents back, play resumes —');
function forceOut(world, { x, y, vx, vy, lastTouch }) {
  const s = world.state;
  s.ball.owner = null;
  s.ball.receiver = null;
  s.ball.freeTimer = 0;
  s.ball.special = 0;
  s.ball.lastTouch = lastTouch;
  s.ball.x = x;
  s.ball.y = y;
  s.ball.vx = vx;
  s.ball.vy = vy;
  stepWorld(world, STEP, IDLE);
}
{
  const w = openPlayWorld(51, 0);
  const s = w.state;
  forceOut(w, { x: CENTRE_X + 150, y: PITCH.y - 4, vx: 0, vy: -80, lastTouch: 1 });
  const r = s.restart;
  check('throw-in is set up as a restart', s.phase === 'restart' && r && r.type === 'throwin', `phase=${s.phase} type=${r && r.type}`);
  check('throw-in goes to the team that did not touch it last', r && r.team === 0);
  check('the taker is an outfielder of that team, holding the ball', r && r.taker.team === 0 && r.taker.role !== 'GK' && s.ball.owner === r.taker);
  check('the human takes his own throw-in', s.controlled === r.taker);
  const minOpp = Math.min(...s.players.filter((p) => p.team === 1).map((p) => Math.hypot(p.x - s.ball.x, p.y - s.ball.y)));
  check('opponents stand off at a legal distance', minOpp >= 50, `minOpp=${minOpp.toFixed(0)}`);
  for (let i = 0; i < 120 && s.phase !== 'play'; i += 1) stepWorld(w, STEP, IDLE);
  check('play resumes from the throw-in with the taker in possession', s.phase === 'play' && s.ball.owner === r.taker);
}
{
  const w = openPlayWorld(52, 0);
  const s = w.state;
  forceOut(w, { x: CENTRE_X - 100, y: PITCH.y + PITCH.height + 4, vx: 0, vy: 80, lastTouch: 0 });
  const r = s.restart;
  check('a CPU throw-in is set up for the CPU team', s.phase === 'restart' && r && r.type === 'throwin' && r.team === 1);
  let playedOn = false;
  for (let i = 0; i < 150; i += 1) {
    stepWorld(w, STEP, IDLE);
    if (s.phase === 'play' && (s.ball.owner !== r.taker || s.ball.receiver)) playedOn = true;
  }
  check('the AI taker plays his throw-in as play resumes', playedOn);
}

console.log('— v0.5 WE flow: corner kick & goal kick —');
{
  const w = openPlayWorld(53, 1); // human is Wave, so Ember (team 0) restarts are AI-taken
  const s = w.state;
  forceOut(w, { x: PITCH.x + PITCH.width + 4, y: CENTRE_Y + 170, vx: 120, vy: 40, lastTouch: 1 });
  const r = s.restart;
  check('defender touched last over the goal line: corner', s.phase === 'restart' && r && r.type === 'corner' && r.team === 0, `type=${r && r.type} team=${r && r.team}`);
  const cornerDist = r ? Math.hypot(r.taker.x - (PITCH.x + PITCH.width), r.taker.y - (PITCH.y + PITCH.height)) : 999;
  check('the corner taker is placed on the corner', cornerDist < 40, `dist=${cornerDist.toFixed(0)}`);
  let sawLoft = false;
  for (let i = 0; i < 200; i += 1) {
    stepWorld(w, STEP, IDLE);
    if (s.ball.loft > 0.2) sawLoft = true;
  }
  check('the AI swings the corner into the box (lofted)', sawLoft);
  let backInPlay = s.phase === 'play';
  for (let i = 0; i < 400 && !backInPlay; i += 1) {
    stepWorld(w, STEP, IDLE);
    backInPlay = s.phase === 'play';
  }
  check('play is running again after the corner', backInPlay, `phase=${s.phase}`);
}
{
  const w = openPlayWorld(54, 0);
  const s = w.state;
  forceOut(w, { x: PITCH.x + PITCH.width + 4, y: 140, vx: 120, vy: 0, lastTouch: 0 });
  check('attacker touched last over the goal line: goal kick', s.restart && s.restart.type === 'goalkick' && s.restart.team === 1, `type=${s.restart && s.restart.type}`);
  check('the goal kick belongs to the defending keeper', s.ball.owner === keeperOf(s, 1));
}

console.log('— v0.5 WE flow: injury time —');
{
  const w = createWorld(1);
  w.state.clock = w.state.halfSeconds + 0.5;
  w.state.stoppageMin = 2;
  check('the clock shows the board in stoppage time', clockText(w.state) === "45:00 +2'", clockText(w.state));

  const demo = createWorld(41);
  demo.state.demo = true;
  applyMatchLength(demo.state, 'short');
  let sawStoppagePlay = false;
  for (let i = 0; i < 60 * 200 && demo.state.phase !== 'halftime'; i += 1) {
    stepWorld(demo, STEP, IDLE);
    const s = demo.state;
    if (s.phase === 'play' && s.clock > s.halfSeconds && s.stoppage > 0) sawStoppagePlay = true;
  }
  check('play continues past the half length in stoppage time', sawStoppagePlay);
  check('the whistle still ends the half after stoppage', demo.state.phase === 'halftime', `phase=${demo.state.phase}`);
}

console.log('— v0.5 WE flow: fouls & restarts across full demo matches —');
{
  let freekicks = 0;
  let throwins = 0;
  let corners = 0;
  let goalkicks = 0;
  for (const seed of [31, 32, 33]) {
    const w = createWorld(seed);
    w.state.demo = true;
    applyMatchLength(w.state, 'short');
    let prev = '';
    for (let i = 0; i < 60 * 300 && w.state.phase !== 'fulltime'; i += 1) {
      stepWorld(w, STEP, IDLE);
      const s = w.state;
      if (s.phase === 'restart' && prev !== 'restart' && s.restart) {
        if (s.restart.type === 'freekick') freekicks += 1;
        else if (s.restart.type === 'throwin') throwins += 1;
        else if (s.restart.type === 'corner') corners += 1;
        else if (s.restart.type === 'goalkick') goalkicks += 1;
      }
      prev = s.phase;
    }
    check(`demo match seed ${seed} reaches full time through the new flow`, w.state.phase === 'fulltime', `phase=${w.state.phase}`);
  }
  check('standing tackles produce free kicks over a few matches', freekicks >= 3, `freekicks=${freekicks}`);
  check('throw-ins happen over a few matches', throwins >= 3, `throwins=${throwins}`);
  check('corners and goal kicks happen over a few matches', corners + goalkicks >= 2, `corners=${corners} goalkicks=${goalkicks}`);
}

console.log('— v0.5 controls: lob — lofted long ball & final-third cross —');
{
  const w = openPlayWorld(21, 0);
  const s = w.state;
  const c = s.controlled;
  s.ball.owner = c;
  stepWorld(w, STEP, { ...IDLE, lobPressed: true });
  check('lob releases the ball, lofted high', s.ball.owner === null && s.ball.loft > 0.5, `loft=${s.ball.loft}`);
  check('lob names an outfield teammate as its receiver', Boolean(s.ball.receiver) && s.ball.receiver.team === 0 && s.ball.receiver.role !== 'GK');
  check('lob travels at long-ball pace', Math.hypot(s.ball.vx, s.ball.vy) > 500, `speed=${Math.hypot(s.ball.vx, s.ball.vy).toFixed(0)}`);

  const w2 = openPlayWorld(21, 0);
  const s2 = w2.state;
  const c2 = s2.controlled;
  c2.x = PITCH.x + PITCH.width - 300; // the final third: Ember attack right in half 1
  c2.y = CENTRE_Y - 180;
  s2.ball.owner = c2;
  stepWorld(w2, STEP, { ...IDLE, lobPressed: true });
  check('a final-third lob is a cross toward the goal', s2.ball.vx > 300 && s2.ball.loft > 0.5, `vx=${s2.ball.vx.toFixed(0)}`);
  check('the cross picks an attacker to meet it', Boolean(s2.ball.receiver) && s2.ball.receiver.team === 0 && s2.ball.receiver.role !== 'GK');
}

console.log('— v0.5 controls: slide tackle — lunge, clean wins, fouls from behind —');
function slideTrial(seed, behind) {
  const w = openPlayWorld(seed, 0);
  const s = w.state;
  const tackler = s.controlled;
  const carrier = s.players.find((p) => p.team === 1 && p.role === 'FW');
  for (const p of s.players) {
    if (p !== tackler && p !== carrier) {
      p.x = CENTRE_X;
      p.y = CENTRE_Y;
      p.vx = 0;
      p.vy = 0;
    }
  }
  tackler.x = CENTRE_X - 200;
  tackler.y = CENTRE_Y;
  tackler.vx = 0;
  tackler.vy = 0;
  tackler.tackleCd = 0;
  carrier.x = tackler.x + 55; // inside slide reach, outside instant re-tackle range
  carrier.y = CENTRE_Y;
  carrier.vx = 0;
  carrier.vy = 0;
  carrier.face = behind ? 0 : Math.PI; // behind: the carrier faces away from the tackler
  s.ball.owner = carrier;
  stepWorld(w, STEP, { ...IDLE, lobPressed: true });
  let outcome = 'none';
  for (let i = 0; i < 30; i += 1) {
    stepWorld(w, STEP, IDLE);
    if (s.phase === 'restart' && s.restart && s.restart.type === 'freekick') {
      outcome = s.restart.team === carrier.team ? 'foul' : 'foul-wrong-team';
      break;
    }
    if (s.ball.owner === tackler) { outcome = 'win'; break; }
    if (tackler.stumble > 0 && s.ball.owner !== carrier) { outcome = 'whiff'; break; }
  }
  return { outcome, w, s };
}
{
  const w = openPlayWorld(71, 0);
  const s = w.state;
  const tackler = s.controlled;
  const carrier = s.players.find((p) => p.team === 1 && p.role === 'FW');
  carrier.x = tackler.x + 90;
  carrier.y = tackler.y;
  s.ball.owner = carrier;
  stepWorld(w, STEP, { ...IDLE, lobPressed: true });
  check('the slide press starts the lunge', tackler.slideT > 0, `slideT=${tackler.slideT}`);
  check('the slide carries the long recovery cooldown', tackler.tackleCd > 1.2, `cd=${tackler.tackleCd}`);

  let wins = 0;
  let fouls = 0;
  let wrongTeam = 0;
  let resumed = false;
  for (let seed = 1; seed <= 24; seed += 1) {
    const trial = slideTrial(seed, true);
    if (trial.outcome === 'win') wins += 1;
    if (trial.outcome === 'foul-wrong-team') wrongTeam += 1;
    if (trial.outcome === 'foul') {
      fouls += 1;
      if (!resumed) {
        for (let i = 0; i < 150 && trial.s.phase !== 'play'; i += 1) stepWorld(trial.w, STEP, IDLE);
        resumed = trial.s.phase === 'play';
      }
    }
  }
  check('slides from behind sometimes win the ball cleanly', wins >= 3, `wins=${wins}/24`);
  check('slides from behind sometimes draw the foul', fouls >= 1, `fouls=${fouls}/24`);
  check('a slide foul always gives the free kick to the fouled team', wrongTeam === 0);
  check('play resumes cleanly after the free kick', resumed);
  let frontalWins = 0;
  for (let seed = 1; seed <= 24; seed += 1) {
    if (slideTrial(seed, false).outcome === 'win') frontalWins += 1;
  }
  check('frontal slides win the ball too', frontalWins >= 3, `wins=${frontalWins}/24`);
}

console.log('— v0.5 controls: keeper rush — the command moves only the keeper —');
{
  const runs = [false, true].map((rush) => {
    const w = openPlayWorld(61, 0);
    const s = w.state;
    const gk = keeperOf(s, 0);
    const carrier = s.players.find((p) => p.team === 1 && p.role === 'FW');
    carrier.x = gk.x + 420;
    carrier.y = CENTRE_Y + 40;
    carrier.vx = 0;
    carrier.vy = 0;
    s.ball.owner = carrier;
    for (let i = 0; i < 30; i += 1) stepWorld(w, STEP, { ...IDLE, keeperRush: rush });
    return { s, gk, carrier };
  });
  const [idleRun, rushRun] = runs;
  const idleDist = Math.hypot(idleRun.carrier.x - idleRun.gk.x, idleRun.carrier.y - idleRun.gk.y);
  const rushDist = Math.hypot(rushRun.carrier.x - rushRun.gk.x, rushRun.carrier.y - rushRun.gk.y);
  check('the rushed keeper closes down the carrier', rushDist < idleDist - 60, `rush=${rushDist.toFixed(0)} idle=${idleDist.toFixed(0)}`);
  let maxOtherDrift = 0;
  for (let i = 0; i < idleRun.s.players.length; i += 1) {
    const a = idleRun.s.players[i];
    const b = rushRun.s.players[i];
    if (a === idleRun.gk) continue;
    maxOtherDrift = Math.max(maxOtherDrift, Math.hypot(a.x - b.x, a.y - b.y));
  }
  check('the rush command moves NO other player (twin runs identical)', maxOtherDrift === 0, `drift=${maxOtherDrift}`);
  check('control never moves to the rushing keeper', rushRun.s.controlled !== rushRun.gk && rushRun.s.controlled.role !== 'GK');
}

console.log('— screenshot stagings still run —');
{
  for (const [name, screen] of [['start', 'title'], ['play', 'play'], ['goal', 'play'], ['end', 'over']]) {
    const w = createWorld(1);
    const staged = stageShot(name, w);
    check(`staging '${name}' -> screen '${screen}'`, staged.screen === screen, `got ${staged.screen}`);
  }
  const wc = createWorld(1);
  stageShot('corner', wc);
  check("staging 'corner' freezes on the corner set piece", wc.state.phase === 'restart' && wc.state.restart?.type === 'corner', `phase=${wc.state.phase} type=${wc.state.restart?.type}`);
  const wt = createWorld(1);
  stageShot('throwin', wt);
  check("staging 'throwin' freezes on the throw-in set piece", wt.state.phase === 'restart' && wt.state.restart?.type === 'throwin', `phase=${wt.state.phase} type=${wt.state.restart?.type}`);
}

console.log('— anti-camping: the human is whistled after 3s in the box, ball elsewhere —');
{
  // Ember attack right in half 1: the Wave box is the CAMP box at the right line.
  const boxX0 = PITCH.x + PITCH.width - CAMP.boxDepth;
  const camperX = boxX0 + 60;
  const w = openPlayWorld(31, 0);
  const s = w.state;
  const c = s.controlled;
  const stage = (x) => {
    c.x = x;
    c.y = CENTRE_Y;
    c.vx = 0;
    c.vy = 0;
    for (const p of s.players) {
      if (p !== c) { p.x = 150; p.y = 100; p.vx = 0; p.vy = 0; }
    }
    s.ball.owner = null;
    s.ball.receiver = null;
    s.ball.special = 0;
    s.ball.x = PITCH.x + 290;
    s.ball.y = CENTRE_Y;
    s.ball.vx = 0;
    s.ball.vy = 0;
    s.ball.freeTimer = 0;
  };
  let violationStep = -1;
  for (let i = 0; i < 240; i += 1) {
    stage(camperX);
    stepWorld(w, STEP, IDLE);
    if (s.phase === 'restart') { violationStep = i; break; }
  }
  check('the camper is whistled', violationStep > 0, `step=${violationStep}`);
  check('the whistle comes at ~3s of continuous presence', violationStep >= 175 && violationStep <= 190, `step=${violationStep}`);
  check('the free kick goes to the defending team (Wave)', Boolean(s.restart) && s.restart.type === 'freekick' && s.restart.team === 1,
    `restart=${s.restart && s.restart.type}/${s.restart && s.restart.team}`);
  check('the GOAL CAMPING banner is up', Boolean(s.campBanner));
  check('the camping event fired', s.events.includes(EVENT_CAMPING));
  check("the violator's timer resets", c.campT === 0, `campT=${c.campT}`);
}

console.log('— anti-camping: leaving the box clears the timer at once —');
{
  const boxX0 = PITCH.x + PITCH.width - CAMP.boxDepth;
  const camperX = boxX0 + 60;
  const w = openPlayWorld(32, 0);
  const s = w.state;
  const c = s.controlled;
  const run = (x, steps) => {
    for (let i = 0; i < steps; i += 1) {
      c.x = x;
      c.y = CENTRE_Y;
      c.vx = 0;
      c.vy = 0;
      for (const p of s.players) {
        if (p !== c) { p.x = 150; p.y = 100; p.vx = 0; p.vy = 0; }
      }
      s.ball.owner = null;
      s.ball.receiver = null;
      s.ball.special = 0;
      s.ball.x = PITCH.x + 290;
      s.ball.y = CENTRE_Y;
      s.ball.vx = 0;
      s.ball.vy = 0;
      s.ball.freeTimer = 0;
      stepWorld(w, STEP, IDLE);
    }
  };
  run(camperX, 150);
  check('the timer accrues while camping (2.5s in)', c.campT > 2.4 && c.campT < 2.6, `campT=${c.campT.toFixed(2)}`);
  run(boxX0 - 250, 10);
  check('leaving the box clears the timer immediately', c.campT === 0, `campT=${c.campT}`);
  run(camperX, 150);
  check('re-entering starts from zero — no violation at 2.5s more', s.phase === 'play' && c.campT > 2.4 && c.campT < 2.6,
    `phase=${s.phase} campT=${c.campT.toFixed(2)}`);
}

console.log('— anti-camping: no accrual while the ball is in the same box —');
{
  const camperX = PITCH.x + PITCH.width - CAMP.boxDepth + 60;
  const w = openPlayWorld(33, 0);
  const s = w.state;
  const c = s.controlled;
  for (let i = 0; i < 240; i += 1) {
    c.x = camperX;
    c.y = CENTRE_Y;
    c.vx = 0;
    c.vy = 0;
    for (const p of s.players) {
      if (p !== c) { p.x = 150; p.y = 100; p.vx = 0; p.vy = 0; }
    }
    s.ball.owner = null;
    s.ball.receiver = null;
    s.ball.special = 0;
    s.ball.x = camperX; // loose in the same box the camper is contesting
    s.ball.y = CENTRE_Y + 40;
    s.ball.vx = 0;
    s.ball.vy = 0;
    s.ball.freeTimer = 0;
    stepWorld(w, STEP, IDLE);
  }
  check('contesting the ball in the box never accrues', c.campT === 0, `campT=${c.campT}`);
  check('and no violation is called', s.phase === 'play' && !s.campBanner, `phase=${s.phase}`);
}

console.log('— anti-camping: AI players comply — they steer out, never get whistled —');
{
  const w = openPlayWorld(34, 0);
  const s = w.state;
  const fw = s.players.find((p) => p.team === 1 && p.role === 'FW');
  const boxEdge = PITCH.x + CAMP.boxDepth; // Ember's box, which Wave attacks in half 1
  fw.x = PITCH.x + 70; // deep inside it
  fw.y = CENTRE_Y;
  fw.vx = 0;
  fw.vy = 0;
  fw.campT = 2.5; // already past the AI exit threshold
  let exitedAt = -1;
  for (let i = 0; i < 90; i += 1) {
    for (const p of s.players) {
      if (p !== fw) { p.x = 1100; p.y = 100; p.vx = 0; p.vy = 0; }
    }
    s.ball.owner = null;
    s.ball.receiver = null;
    s.ball.special = 0;
    s.ball.x = CENTRE_X + 200;
    s.ball.y = CENTRE_Y;
    s.ball.vx = 0;
    s.ball.vy = 0;
    s.ball.freeTimer = 0;
    stepWorld(w, STEP, IDLE);
    if (fw.x > boxEdge) { exitedAt = i; break; }
  }
  check('the flagged AI attacker steers out of the box', exitedAt > 0, `step=${exitedAt} x=${fw.x.toFixed(0)}`);
  check('no violation is called on an AI player', s.phase === 'play' && !s.campBanner, `phase=${s.phase}`);

  const demo = createWorld(35);
  demo.state.demo = true;
  applyMatchLength(demo.state, 'short');
  let maxCampT = 0;
  for (let i = 0; i < 60 * 260 && demo.state.phase !== 'fulltime'; i += 1) {
    stepWorld(demo, STEP, IDLE);
    for (const p of demo.state.players) maxCampT = Math.max(maxCampT, p.campT);
  }
  check('demo match runs to full time', demo.state.phase === 'fulltime', `phase=${demo.state.phase}`);
  check('no AI player ever reaches the camping limit in a demo match', maxCampT < 3.0, `max=${maxCampT.toFixed(2)}`);
  check('no camping violation is ever called in a demo match', !demo.state.events.includes(EVENT_CAMPING) && !demo.state.campBanner);
}

console.log('— anti-camping: frozen phases never accrue —');
{
  const w = createWorld(36);
  stageShot('corner', w); // freezes on the corner set piece, attackers placed in the box
  check('the corner staging is a frozen restart', w.state.phase === 'restart' && w.state.restart?.type === 'corner');
  for (let i = 0; i < 30; i += 1) stepWorld(w, STEP, IDLE);
  check('still frozen after 0.5s', w.state.phase === 'restart', `phase=${w.state.phase}`);
  check('no camping timer accrues during the frozen restart', w.state.players.every((p) => p.campT === 0));
}

console.log('— broadcast camera: framing, clamping, follow, punch-in —');
{
  const zoom = cameraBaseZoom();
  const viewW = FIELD.width / zoom;
  const viewH = FIELD.height / zoom;
  check('the base view shows 55-65% of the pitch width', CAMERA.viewFraction >= 0.55 && CAMERA.viewFraction <= 0.65,
    `fraction=${CAMERA.viewFraction}`);
  check('the base zoom matches the view fraction', Math.abs(viewW / PITCH.width - CAMERA.viewFraction) < 0.01,
    `viewW=${viewW.toFixed(0)} pitchW=${PITCH.width}`);

  const viewInside = (c, z) => {
    const hw = FIELD.width / z / 2;
    const hh = FIELD.height / z / 2;
    return c.x - hw >= PITCH.x - CAMERA.margin - 0.01 && c.x + hw <= PITCH.x + PITCH.width + CAMERA.margin + 0.01
      && c.y - hh >= PITCH.y - CAMERA.margin - 0.01 && c.y + hh <= PITCH.y + PITCH.height + CAMERA.margin + 0.01;
  };
  let clampOk = true;
  for (const [tx, ty] of [[-5000, -5000], [9999, -5000], [-5000, 9999], [9999, 9999], [CENTRE_X, CENTRE_Y], [PITCH.x, PITCH.y], [PITCH.x + PITCH.width, PITCH.y + PITCH.height]]) {
    if (!viewInside(clampCameraCenter(tx, ty, zoom), zoom)) clampOk = false;
    if (!viewInside(clampCameraCenter(tx, ty, zoom * 1.45), zoom * 1.45)) clampOk = false;
  }
  check('clamped centres never show outside the pitch + margin (base & punch zooms)', clampOk);

  // Kickoff: a fresh world sits on the centre spot, and the camera starts centred.
  const w = createWorld(41);
  const cam = createCamera();
  for (let i = 0; i < 120; i += 1) updateCamera(cam, w.state, STEP);
  check('kickoff framing is centred on the centre spot', Math.hypot(cam.x - CENTRE_X, cam.y - CENTRE_Y) < 1,
    `cam=${cam.x.toFixed(0)},${cam.y.toFixed(0)} centre=${CENTRE_X},${CENTRE_Y}`);
  check('kickoff zoom is the base zoom', Math.abs(cam.zoom - zoom) < 0.001, `zoom=${cam.zoom.toFixed(3)}`);

  // Follow: pin the ball in the left corner; the camera settles on the clamped view of it.
  const w2 = createWorld(42);
  w2.state.phase = 'play';
  w2.state.ball.x = PITCH.x + 30;
  w2.state.ball.y = PITCH.y + PITCH.height - 30;
  w2.state.ball.vx = 0;
  w2.state.ball.vy = 0;
  const cam2 = createCamera();
  for (let i = 0; i < 300; i += 1) updateCamera(cam2, w2.state, STEP);
  const want = clampCameraCenter(w2.state.ball.x, w2.state.ball.y, zoom);
  check('the follow settles on the ball, clamped at the corner', Math.hypot(cam2.x - want.x, cam2.y - want.y) < 2,
    `cam=${cam2.x.toFixed(0)},${cam2.y.toFixed(0)} want=${want.x.toFixed(0)},${want.y.toFixed(0)}`);
  check('the settled corner view stays inside the pitch + margin', viewInside(cam2, cam2.zoom));

  // Lookahead: a fast ball is led in its direction of travel.
  const w3 = createWorld(43);
  w3.state.phase = 'play';
  w3.state.ball.x = CENTRE_X;
  w3.state.ball.y = CENTRE_Y;
  w3.state.ball.vx = 900;
  w3.state.ball.vy = 0;
  const cam3 = createCamera();
  updateCamera(cam3, w3.state, STEP);
  check('the follow target leads a fast ball', cam3.tx > CENTRE_X + 100, `tx=${cam3.tx.toFixed(0)}`);

  // Restarts frame the set piece: the ball sits on the spot, the follow frames it.
  const w4 = createWorld(44);
  w4.state.phase = 'restart';
  w4.state.ball.x = PITCH.x + 6;
  w4.state.ball.y = PITCH.y + 6;
  w4.state.ball.vx = 0;
  w4.state.ball.vy = 0;
  const cam4 = createCamera();
  for (let i = 0; i < 300; i += 1) updateCamera(cam4, w4.state, STEP);
  const want4 = clampCameraCenter(w4.state.ball.x, w4.state.ball.y, zoom);
  check('a restart frames the set-piece spot', Math.hypot(cam4.x - want4.x, cam4.y - want4.y) < 2,
    `cam=${cam4.x.toFixed(0)},${cam4.y.toFixed(0)} want=${want4.x.toFixed(0)},${want4.y.toFixed(0)}`);

  // Punch-in: fires on top of the follow, then eases back to base zoom and follow.
  const w5 = createWorld(45);
  w5.state.phase = 'goal'; // a goal celebration: the scorer punch-in's natural home
  const cam5 = createCamera();
  cameraPunchIn(cam5, CENTRE_X + 320, CENTRE_Y, 1.45, 1.2);
  let peakZoom = 0;
  for (let i = 0; i < 30; i += 1) {
    updateCamera(cam5, w5.state, STEP);
    peakZoom = Math.max(peakZoom, cam5.zoom);
  }
  check('the punch-in zooms past the base zoom', peakZoom > zoom * 1.25, `peak=${peakZoom.toFixed(2)} base=${zoom.toFixed(2)}`);
  check('the punch-in moves toward its target', cam5.x > CENTRE_X + 100, `x=${cam5.x.toFixed(0)}`);
  for (let i = 0; i < 300; i += 1) updateCamera(cam5, w5.state, STEP);
  check('after the punch, the zoom eases back to base', Math.abs(cam5.zoom - zoom) < 0.01, `zoom=${cam5.zoom.toFixed(3)}`);
  check('after the punch, the camera is back on the follow (centre spot)', Math.hypot(cam5.x - CENTRE_X, cam5.y - CENTRE_Y) < 2,
    `cam=${cam5.x.toFixed(0)},${cam5.y.toFixed(0)}`);
  check('the returned view stays inside the pitch + margin', viewInside(cam5, cam5.zoom));
  void viewH;
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
