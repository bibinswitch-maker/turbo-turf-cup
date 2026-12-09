// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the real rules
// forward from a fresh world in demo mode (both teams run by the match AI, exactly as in a
// real game), so the frame is what actual play looks like and the same seed always gives
// the same frame.

import { PITCH, STEP } from './config.js';
import { CENTRE_X, CENTRE_Y, EVENT_GOAL, performSpecialShot, stepWorld } from './world.js';
import { createRandom } from './random.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const IDLE_INPUT = { x: 0, y: 0, sprint: false, shootHeld: false, passPressed: false, specialPressed: false };

function runSeconds(world, seconds) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    world.state.events.length = 0;
    stepWorld(world, STEP, IDLE_INPUT);
  }
}

function runUntilGoal(world, limitSeconds) {
  const steps = Math.floor(limitSeconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    world.state.events.length = 0;
    stepWorld(world, STEP, IDLE_INPUT);
    if (world.state.events.includes(EVENT_GOAL)) {
      // Let the celebration run a moment so the banner and confetti are mid-flight.
      runSeconds(world, 0.9);
      return true;
    }
  }
  return false;
}

function runUntilFullTime(world, limitSeconds) {
  const steps = Math.floor(limitSeconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    world.state.events.length = 0;
    stepWorld(world, STEP, IDLE_INPUT);
    if (world.state.phase === 'fulltime') return true;
  }
  return false;
}

/**
 * Set `world` to the named scene (start, play, goal or end; any other name is start) and
 * return the screen to draw over it.
 */
export function stageShot(name, world) {
  world.reset();
  world.state.demo = true;
  if (name === 'play') {
    runSeconds(world, 26);
    // Stage the money shot: a Meteor Breaker special, caught mid-flight with its banner up.
    const state = world.state;
    const fw = state.players.find((p) => p.team === 0 && p.role === 'FW');
    fw.x = CENTRE_X + 170;
    fw.y = CENTRE_Y - 70;
    fw.face = 0;
    state.ball.owner = fw;
    state.ball.x = fw.x + 14;
    state.ball.y = fw.y;
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.tp[0] = 100;
    performSpecialShot(state, fw, createRandom(99));
    runSeconds(world, 0.22);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'goal') {
    runUntilGoal(world, 120);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'corner' || name === 'throwin') {
    runSeconds(world, 6);
    const state = world.state;
    // Force the ball out of play off a known last touch and freeze on the set piece.
    state.phase = 'play';
    state.ball.owner = null;
    state.ball.receiver = null;
    state.ball.freeTimer = 0;
    state.ball.special = 0;
    if (name === 'corner') {
      // Over the right goal line (Wave defend it in half 1) off a Wave man: Ember corner.
      state.ball.lastTouch = 1;
      state.ball.x = PITCH.x + PITCH.width + 4;
      state.ball.y = CENTRE_Y + 170;
      state.ball.vx = 120;
      state.ball.vy = 40;
    } else {
      // Over the top sideline off an Ember man: a Wave throw-in.
      state.ball.lastTouch = 0;
      state.ball.x = CENTRE_X + 200;
      state.ball.y = PITCH.y - 4;
      state.ball.vx = 0;
      state.ball.vy = -80;
    }
    for (let i = 0; i < 90 && state.phase !== 'restart'; i += 1) {
      state.events.length = 0;
      stepWorld(world, STEP, IDLE_INPUT);
    }
    return { screen: SCREEN_PLAY };
  }
  if (name === 'end') {
    runUntilFullTime(world, 400);
    return { screen: SCREEN_OVER };
  }
  runSeconds(world, 3);
  return { screen: SCREEN_TITLE };
}
