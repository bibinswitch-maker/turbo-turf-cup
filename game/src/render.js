// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// logical field is scaled to fit the window and centred. The stadium, striped pitch, goals,
// kit-coloured players with running legs, the ball, the scoreboard with the match clock,
// and the title / half-time / full-time panels are all drawn here.

import { BALL, CAMP, DIFFICULTY, FIELD, FONT, GOAL, MATCH_LENGTHS, PALETTE, PITCH, PLAYER, SKIN_TONES, TEAM_AWAY, TEAM_HOME, TECHNIQUE } from './config.js';
import { attackDir, CENTRE_X, CENTRE_Y, clockText } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_SETUP = 'setup';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';

const TEAMS = [TEAM_HOME, TEAM_AWAY];

// Screen-space centre for HUD and panels. (CENTRE_X/CENTRE_Y are the pitch centre
// in world coordinates — the same numbers when the pitch filled the field, and
// very different ones now that the camera shows only part of a bigger pitch.)
const SCREEN_X = FIELD.width / 2;
const SCREEN_Y = FIELD.height / 2;
const HAIR = ['#241a12', '#4a2f1b', '#101010', '#6e5636'];

// The stadium bowl in world coordinates: a ring of stands around the pitch,
// wide enough that the broadcast camera (which never shows beyond the pitch
// plus CAMERA.margin) always has ground under its frame.
const BOWL = {
  x0: PITCH.x - 170,
  y0: PITCH.y - 170,
  x1: PITCH.x + PITCH.width + 170,
  y1: PITCH.y + PITCH.height + 170,
};

// A fixed crowd: dots in the stands, two thirds in home colours on the home side. Positions
// are generated once from a tiny inline generator so every frame and screenshot agrees.
const CROWD = [];
{
  let s = 1234567;
  const rnd = () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  for (let i = 0; i < 1100; i += 1) {
    const side = rnd();
    let x;
    let y;
    if (side < 0.42) {
      x = BOWL.x0 + rnd() * (BOWL.x1 - BOWL.x0);
      y = BOWL.y0 + rnd() * (PITCH.y - 62 - BOWL.y0);
    } else if (side < 0.84) {
      x = BOWL.x0 + rnd() * (BOWL.x1 - BOWL.x0);
      y = PITCH.y + PITCH.height + 62 + rnd() * (BOWL.y1 - PITCH.y - PITCH.height - 62);
    } else if (side < 0.92) {
      x = BOWL.x0 + rnd() * (PITCH.x - 62 - BOWL.x0);
      y = PITCH.y + rnd() * PITCH.height;
    } else {
      x = PITCH.x + PITCH.width + 62 + rnd() * (BOWL.x1 - PITCH.x - PITCH.width - 62);
      y = PITCH.y + rnd() * PITCH.height;
    }
    const homeBias = x < CENTRE_X ? 0.72 : 0.3;
    CROWD.push({ x, y, home: rnd() < homeBias, tone: rnd(), phase: rnd() * Math.PI * 2 });
  }
}

// Broadcast camera positions: behind each goal and on the south touchline.
const CAMERAS = [
  { x: PITCH.x - 35, y: CENTRE_Y },
  { x: PITCH.x + PITCH.width + 35, y: CENTRE_Y },
  { x: CENTRE_X + 420, y: PITCH.y + PITCH.height + 19 },
];

function drawTerraces(ctx) {
  // Stepped grandstand concrete behind the crowd on all four sides of the bowl.
  ctx.fillStyle = '#131c31';
  ctx.fillRect(BOWL.x0, BOWL.y0, BOWL.x1 - BOWL.x0, BOWL.y1 - BOWL.y0);
  ctx.fillStyle = '#1b2745';
  for (let i = 0; i < 4; i += 1) {
    ctx.fillRect(BOWL.x0, BOWL.y0 + 4 + i * 13, BOWL.x1 - BOWL.x0, 6);
    ctx.fillRect(BOWL.x0, BOWL.y1 - 10 - i * 13, BOWL.x1 - BOWL.x0, 6);
  }
  for (let i = 0; i < 4; i += 1) {
    ctx.fillRect(BOWL.x0 + 4 + i * 20, BOWL.y0 + 60, 9, BOWL.y1 - BOWL.y0 - 120);
    ctx.fillRect(BOWL.x1 - 13 - i * 20, BOWL.y0 + 60, 9, BOWL.y1 - BOWL.y0 - 120);
  }
}

function drawFloodlights(ctx) {
  for (const [fx, fy] of [[BOWL.x0 + 30, BOWL.y0 + 26], [BOWL.x1 - 30, BOWL.y0 + 26], [BOWL.x0 + 30, BOWL.y1 - 26], [BOWL.x1 - 30, BOWL.y1 - 26]]) {
    const glow = ctx.createRadialGradient(fx, fy, 4, fx, fy, 120);
    glow.addColorStop(0, 'rgba(255,244,200,0.16)');
    glow.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(fx - 120, fy - 120, 240, 240);
    ctx.fillStyle = '#263354';
    ctx.fillRect(fx - 10, fy - 6, 20, 12);
    ctx.fillStyle = '#ffeeb0';
    for (let r = 0; r < 2; r += 1) {
      for (let c = 0; c < 3; c += 1) ctx.fillRect(fx - 8 + c * 6, fy - 4 + r * 5, 4, 3);
    }
  }
}

function drawCameraCrews(ctx, state) {
  for (const cam of CAMERAS) {
    const angle = Math.atan2(state.ball.y - cam.y, state.ball.x - cam.x);
    // The operator: a still silhouette standing behind the camera.
    const ox = cam.x - Math.cos(angle) * 14;
    const oy = cam.y - Math.sin(angle) * 14;
    ctx.fillStyle = '#0d1524';
    ctx.fillRect(ox - 3, oy - 1, 6, 9);
    ctx.beginPath();
    ctx.arc(ox, oy - 4, 3.6, 0, Math.PI * 2);
    ctx.fill();
    // Tripod legs.
    ctx.strokeStyle = '#0a0f1e';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cam.x, cam.y + 2);
    ctx.lineTo(cam.x - 6, cam.y + 10);
    ctx.moveTo(cam.x, cam.y + 2);
    ctx.lineTo(cam.x + 6, cam.y + 10);
    ctx.stroke();
    // Camera body panning to track the ball, tally light blinking red.
    ctx.save();
    ctx.translate(cam.x, cam.y);
    ctx.rotate(angle);
    ctx.fillStyle = '#1d2745';
    ctx.fillRect(-8, -5, 15, 10);
    ctx.fillStyle = '#0a0f1e';
    ctx.fillRect(7, -2.6, 6, 5.2);
    if (Math.sin(state.time * 4) > 0) {
      ctx.fillStyle = '#ff3b30';
      ctx.beginPath();
      ctx.arc(-4, -7.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawStadium(ctx, state) {
  ctx.fillStyle = PALETTE.backdrop;
  ctx.fillRect(BOWL.x0 - 600, BOWL.y0 - 600, BOWL.x1 - BOWL.x0 + 1200, BOWL.y1 - BOWL.y0 + 1200);
  drawTerraces(ctx);
  drawFloodlights(ctx);
  const excite = state.phase === 'goal' ? 3.2 : state.phase === 'fulltime' ? 2 : 0.7;
  for (const fan of CROWD) {
    const bounce = Math.abs(Math.sin(state.time * (2 + excite) + fan.phase)) * excite;
    const y = fan.y - bounce;
    // A little person, not a dot: shirted torso with a head on top.
    ctx.fillStyle = fan.home ? (fan.tone < 0.5 ? '#c94a41' : '#e8e4da') : fan.tone < 0.5 ? '#3a6fb5' : '#dfe6ee';
    ctx.fillRect(fan.x - 1, y, 4.4, 3.6);
    ctx.fillStyle = SKIN_TONES[Math.floor(fan.tone * SKIN_TONES.length) % SKIN_TONES.length];
    ctx.beginPath();
    ctx.arc(fan.x + 1.2, y - 1.6, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
  // Advertising boards around the pitch, original wording only.
  ctx.fillStyle = PALETTE.board;
  ctx.fillRect(PITCH.x - 44, PITCH.y - 40, PITCH.width + 88, 27);
  ctx.fillRect(PITCH.x - 44, PITCH.y + PITCH.height + 13, PITCH.width + 88, 27);
  ctx.fillStyle = '#22314a';
  ctx.font = `700 17px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const words = ['TURBO TURF CUP', 'EMBER FC', 'FRESH TURF ENERGY', 'WAVE FC', 'PLAY BEAUTIFUL'];
  for (let i = 0; i < words.length; i += 1) {
    const x = PITCH.x + ((i + 0.5) / words.length) * PITCH.width;
    ctx.fillText(words[i], x, PITCH.y - 26);
    ctx.fillText(words[(i + 2) % words.length], x, PITCH.y + PITCH.height + 27);
  }
  drawCameraCrews(ctx, state);
}

// Fixed grass speckle, generated once, so the turf has grain without any image asset.
const GRASS = [];
{
  let s = 424243;
  const rnd = () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  for (let i = 0; i < 1500; i += 1) {
    GRASS.push({ x: PITCH.x + rnd() * PITCH.width, y: PITCH.y + rnd() * PITCH.height, light: rnd() < 0.5 });
  }
}

function drawPitch(ctx) {
  const bands = 14;
  for (let i = 0; i < bands; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
    ctx.fillRect(PITCH.x + (i * PITCH.width) / bands, PITCH.y, PITCH.width / bands + 1, PITCH.height);
  }
  for (const speck of GRASS) {
    ctx.fillStyle = speck.light ? 'rgba(255,255,255,0.05)' : 'rgba(0,60,10,0.07)';
    ctx.fillRect(speck.x, speck.y, 3, 2);
  }
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 3;
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
  ctx.beginPath();
  ctx.moveTo(CENTRE_X, PITCH.y);
  ctx.lineTo(CENTRE_X, PITCH.y + PITCH.height);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(CENTRE_X, CENTRE_Y, 107, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = PALETTE.line;
  ctx.beginPath();
  ctx.arc(CENTRE_X, CENTRE_Y, 5, 0, Math.PI * 2);
  ctx.fill();
  for (const dir of [-1, 1]) {
    const gx = dir === -1 ? PITCH.x : PITCH.x + PITCH.width;
    // The penalty box is CAMP's box: the anti-camping zone and the paint agree.
    const boxW = CAMP.boxDepth;
    const boxH = CAMP.boxHalfHeight * 2;
    ctx.strokeRect(dir === -1 ? gx : gx - boxW, CENTRE_Y - boxH / 2, boxW, boxH);
    const smallW = 75;
    const smallH = 218;
    ctx.strokeRect(dir === -1 ? gx : gx - smallW, CENTRE_Y - smallH / 2, smallW, smallH);
    ctx.beginPath();
    ctx.arc(gx + dir * 133, CENTRE_Y, 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGoals(ctx) {
  for (const dir of [-1, 1]) {
    const gx = dir === -1 ? PITCH.x : PITCH.x + PITCH.width;
    const x0 = dir === -1 ? gx - GOAL.depth : gx;
    const y0 = CENTRE_Y - GOAL.mouth / 2;
    ctx.fillStyle = 'rgba(240,246,252,0.30)';
    ctx.fillRect(x0, y0, GOAL.depth, GOAL.mouth);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x0, y0 + (i * GOAL.mouth) / 5);
      ctx.lineTo(x0 + GOAL.depth, y0 + (i * GOAL.mouth) / 5);
      ctx.stroke();
    }
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.strokeRect(x0, y0, GOAL.depth, GOAL.mouth);
  }
}

function drawPlayer(ctx, state, p) {
  const team = TEAMS[p.team];
  // Lightning Dash afterimages trailing the runner.
  if (p.dashT > 0) {
    for (let i = 1; i <= 3; i += 1) {
      ctx.fillStyle = team.kit;
      ctx.globalAlpha = 0.30 - i * 0.08;
      ctx.beginPath();
      ctx.arc(p.x - p.vx * 0.045 * i, p.y - p.vy * 0.045 * i, PLAYER.radius - i, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // A golden aura on the carrier when his team can afford a technique.
  if (state.ball.owner === p && state.tp[p.team] >= TECHNIQUE.shotCost) {
    ctx.strokeStyle = `rgba(242,201,76,${0.55 + Math.sin(state.time * 6) * 0.3})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius + 6 + Math.sin(state.time * 6) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  const speed = Math.hypot(p.vx, p.vy);
  const runPhase = state.time * 13 + p.slot * 1.7;
  const legSwing = clamp01(speed / 240) * 4.5;
  const jump = p.celebrate > 0 ? Math.abs(Math.sin(state.time * 9 + p.slot)) * 9 : 0;
  const bob = speed > 25 ? Math.abs(Math.sin(runPhase)) * 1.6 : Math.sin(state.time * 2.2 + p.slot) * 0.5;
  const lift = jump + bob;

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 11, 11, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  const fx = Math.cos(p.face);
  const fy = Math.sin(p.face);
  const px = -fy;
  const py = fx;

  // Chibi proportions: tiny boots and body, one big cute head.
  // Boots, scurrying alternately while running.
  ctx.fillStyle = '#23262e';
  for (const sideSign of [-1, 1]) {
    const swing = Math.sin(runPhase) * legSwing * sideSign;
    ctx.beginPath();
    ctx.arc(p.x + px * 4.6 * sideSign + fx * swing, p.y + 8.5 + Math.abs(Math.cos(runPhase)) * 1.2, 2.7, 0, Math.PI * 2);
    ctx.fill();
  }
  // Arms: kit sleeves with little hands, swinging against the legs.
  for (const sideSign of [-1, 1]) {
    const swing = Math.sin(runPhase) * legSwing * 0.8 * -sideSign;
    const ax = p.x + px * 9.4 * sideSign + fx * swing;
    const ay = p.y + 1 - lift + Math.abs(Math.sin(runPhase)) * 0.8;
    ctx.fillStyle = team.kit;
    ctx.beginPath();
    ctx.arc(ax, ay, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.role === 'GK' ? PALETTE.gold : SKIN_TONES[p.skin];
    ctx.beginPath();
    ctx.arc(ax + px * 1.6 * sideSign, ay + 2.6, p.role === 'GK' ? 3.2 : 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
  // The small torso in the club kit, number on the chest.
  ctx.fillStyle = team.kit;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 1 - lift, 8.6, 7.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = team.kitDark;
  ctx.fillRect(p.x - 8.6, p.y + 2.6 - lift, 17.2, 3.4);
  ctx.fillStyle = team.shorts;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 6.4 - lift, 7.4, 3.4, 0, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 9px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.number), p.x, p.y - lift + 4.4);

  // The big head: skin, a hair cap with a cowlick, dot eyes, blush cheeks.
  const hx = p.x + fx * 2.2;
  const hy = p.y - 10.5 - lift + fy * 2.2;
  ctx.fillStyle = SKIN_TONES[p.skin];
  ctx.beginPath();
  ctx.arc(hx, hy, 10.6, 0, Math.PI * 2);
  ctx.fill();
  // Blush.
  ctx.fillStyle = 'rgba(244,130,130,0.55)';
  for (const sideSign of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(hx + fx * 3.4 + px * 6.4 * sideSign, hy + fy * 3.4 + 2.8, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
  // Eyes, looking the way the player faces.
  ctx.fillStyle = '#26221f';
  for (const sideSign of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(hx + fx * 4.6 + px * 3.6 * sideSign, hy + fy * 4.6 + 0.6, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Hair: a cap over the top of the head, styled per player so the squad reads
  // as individuals — the playmaker (slot 3) wears an ace dye job (silver for
  // Ember, azure for Wave), and the tuft shape cycles by slot: cowlick, twin
  // tufts, or a mohawk strip.
  const ace = p.slot === 3;
  ctx.fillStyle = ace ? (p.team === 0 ? '#e9ecf4' : '#3f8cff') : HAIR[p.hair];
  ctx.beginPath();
  ctx.arc(hx, hy - 1.8, 10.6, Math.PI * 0.92, Math.PI * 2.08);
  ctx.closePath();
  ctx.fill();
  const style = p.slot % 3;
  ctx.beginPath();
  if (style === 0) {
    ctx.arc(hx + 3.4, hy - 11.4, 3, 0, Math.PI * 2);
  } else if (style === 1) {
    ctx.arc(hx - 3.2, hy - 11.2, 2.6, 0, Math.PI * 2);
    ctx.arc(hx + 3.6, hy - 11.6, 2.6, 0, Math.PI * 2);
  } else {
    ctx.rect(hx - 1.6, hy - 14.6, 3.2, 4.6);
  }
  ctx.fill();
  ctx.beginPath();
  ctx.arc(hx - 9.6, hy - 2.5, 2.8, 0, Math.PI * 2);
  ctx.arc(hx + 9.6, hy - 2.5, 2.8, 0, Math.PI * 2);
  ctx.fill();

  if (p.role === 'GK') {
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 3 - lift, PLAYER.radius + 4.5, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function drawBall(ctx, state) {
  const b = state.ball;
  const speed = Math.hypot(b.vx, b.vy);
  // A lofted ball rides above its shadow, a little larger as it climbs.
  const lift = (b.loft || 0) * 16;
  const ballY = b.y - lift;
  const ballR = BALL.radius + (b.loft || 0) * 2.5;
  if (b.special > 0 && speed > 60) {
    // The Meteor Breaker burns: a comet of flame behind the ball.
    const ux = b.vx / speed;
    const uy = b.vy / speed;
    const flames = ['#ff5722', '#ff7a29', '#ff9a3c', '#ffc93c', '#ffdd55', '#fff3b0'];
    for (let i = 6; i >= 1; i -= 1) {
      const wobble = Math.sin(state.time * 40 + i * 2.1) * 3;
      ctx.fillStyle = flames[i - 1];
      ctx.globalAlpha = 0.85 - i * 0.1;
      ctx.beginPath();
      ctx.arc(b.x - ux * i * 10 - uy * wobble, b.y - uy * i * 10 + ux * wobble, BALL.radius + 5 - i * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (speed > 650) {
    // A motion trail on hard shots and clearances.
    for (let i = 1; i <= 3; i += 1) {
      ctx.fillStyle = `rgba(251,252,254,${0.16 - i * 0.04})`;
      ctx.beginPath();
      ctx.arc(b.x - (b.vx / speed) * i * 11, b.y - (b.vy / speed) * i * 11, BALL.radius - i * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(b.x, b.y + 6, BALL.radius * 1.05, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fbfcfe';
  ctx.beginPath();
  ctx.arc(b.x, ballY, ballR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1c2733';
  const spin = state.time * (2 + speed * 0.02);
  for (let i = 0; i < 3; i += 1) {
    const a = spin + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(b.x + Math.cos(a) * 3.6, ballY + Math.sin(a) * 3.6, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMarker(ctx, state) {
  const p = state.controlled;
  if (!p || state.demo || state.phase === 'fulltime') return;
  const bob = Math.sin(state.time * 5) * 2.5;
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y - PLAYER.radius - 13 + bob);
  ctx.lineTo(p.x - 6, p.y - PLAYER.radius - 21 + bob);
  ctx.lineTo(p.x + 6, p.y - PLAYER.radius - 21 + bob);
  ctx.closePath();
  ctx.fill();
  // Stamina arc under the controlled player.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(p.x, p.y + PLAYER.radius + 9, 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = p.stamina > 0.3 ? '#7be382' : '#e5534b';
  ctx.beginPath();
  ctx.arc(p.x, p.y + PLAYER.radius + 9, 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.stamina);
  ctx.stroke();
  // The WE cursor label: the controlled man's number and role, under his feet.
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `800 11px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`#${p.number} ${p.role}`, p.x, p.y + PLAYER.radius + 40);
  // Anti-camping warning: once the controlled man has CAMP.warnRemaining or less
  // left in the opponent's box, a red ring around him empties with the time he
  // has left and the seconds themselves count down over his head.
  if (p.campT >= CAMP.limit - CAMP.warnRemaining) {
    const remaining = Math.max(0, CAMP.limit - p.campT);
    ctx.strokeStyle = 'rgba(229,83,75,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius + 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#e5534b';
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (remaining / CAMP.warnRemaining));
    ctx.stroke();
    ctx.fillStyle = '#e5534b';
    ctx.font = `900 15px ${FONT}`;
    ctx.fillText(`! ${remaining.toFixed(1)}`, p.x, p.y - PLAYER.radius - 32 + bob);
  }
  // Shot charge bar while the shoot key is held.
  if (state.shootCharge > 0) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(p.x - 24, p.y - PLAYER.radius - 34, 48, 7);
    ctx.fillStyle = state.shootCharge >= 1 ? '#e5534b' : PALETTE.gold;
    ctx.fillRect(p.x - 23, p.y - PLAYER.radius - 33, 46 * state.shootCharge, 5);
  }
  // PASS hold meter: full means releasing now plays a through ball.
  if (state.passHold > 0) {
    const frac = Math.min(1, state.passHold / 0.22);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(p.x - 24, p.y - PLAYER.radius - 45, 48, 7);
    ctx.fillStyle = frac >= 1 ? '#39d0d8' : 'rgba(57,208,216,0.6)';
    ctx.fillRect(p.x - 23, p.y - PLAYER.radius - 44, 46 * frac, 5);
    if (frac >= 1) {
      ctx.fillStyle = '#39d0d8';
      ctx.font = `800 10px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('THROUGH!', p.x, p.y - PLAYER.radius - 50);
    }
  }
}

function drawScoreboard(ctx, state) {
  const w = 340;
  const x = SCREEN_X - w / 2;
  const y = 6;
  ctx.fillStyle = '#0a101c';
  roundRect(ctx, x, y, w, 56, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, 56, 9);
  ctx.stroke();
  ctx.font = `800 20px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = TEAM_HOME.kit;
  ctx.textAlign = 'right';
  ctx.fillText(TEAM_HOME.name, x + 104, y + 20);
  ctx.fillStyle = TEAM_AWAY.kit;
  ctx.textAlign = 'left';
  ctx.fillText(TEAM_AWAY.name, x + w - 104, y + 20);
  ctx.fillStyle = PALETTE.text;
  ctx.textAlign = 'center';
  ctx.font = `800 23px ${FONT}`;
  ctx.fillText(`${state.score[0]} - ${state.score[1]}`, SCREEN_X, y + 19);
  ctx.font = `700 13px ${FONT}`;
  ctx.fillStyle = PALETTE.gold;
  const halfLabel = state.phase === 'fulltime' ? 'FULL TIME' : state.phase === 'halftime' ? 'HALF TIME' : state.half === 1 ? '1ST HALF' : '2ND HALF';
  ctx.fillText(`${halfLabel}   ${clockText(state)}`, SCREEN_X, y + 43);
  // Technique Points bars under the scoreboard: fill them to afford a JURUS.
  const barW = 148;
  const barY = y + 62;
  for (const t of [0, 1]) {
    const bx = t === 0 ? SCREEN_X - barW - 26 : SCREEN_X + 26;
    ctx.fillStyle = 'rgba(10,16,28,0.85)';
    roundRect(ctx, bx, barY, barW, 9, 4);
    ctx.fill();
    const frac = state.tp[t] / TECHNIQUE.max;
    ctx.fillStyle = TEAMS[t].kit;
    if (frac > 0) {
      roundRect(ctx, bx + 1, barY + 1, (barW - 2) * frac, 7, 3);
      ctx.fill();
    }
    if (state.tp[t] >= TECHNIQUE.shotCost) {
      ctx.strokeStyle = `rgba(242,201,76,${0.5 + Math.sin(state.time * 6) * 0.4})`;
      ctx.lineWidth = 1.4;
      roundRect(ctx, bx, barY, barW, 9, 4);
      ctx.stroke();
    }
  }
  ctx.font = `800 10px ${FONT}`;
  ctx.fillStyle = PALETTE.gold;
  ctx.textAlign = 'center';
  ctx.fillText('TP', SCREEN_X, barY + 5);
}

function drawLiveBug(ctx, state) {
  const x = FIELD.width - 96;
  const y = 8;
  ctx.fillStyle = 'rgba(10,16,28,0.82)';
  roundRect(ctx, x, y, 88, 22, 6);
  ctx.fill();
  if (Math.sin(state.time * 3) > -0.4) {
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath();
    ctx.arc(x + 13, y + 11, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 12px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('LIVE', x + 23, y + 11);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `700 10px ${FONT}`;
  ctx.fillText('TTC TV', x + 56, y + 11);
}

function drawTechniqueBanner(ctx, state) {
  if (!state.technique || state.time >= state.technique.until) return;
  const age = TECHNIQUE.bannerSeconds - (state.technique.until - state.time);
  const slide = Math.min(1, age / 0.22);
  const ease = 1 - Math.pow(1 - slide, 3);
  const fade = Math.min(1, (state.technique.until - state.time) / 0.3);
  const team = TEAMS[state.technique.team];
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.translate(SCREEN_X + (1 - ease) * -760, 168);
  ctx.rotate(-0.045);
  ctx.fillStyle = team.kitDark;
  ctx.fillRect(-330, -30, 660, 60);
  ctx.fillStyle = team.kit;
  ctx.fillRect(-330, -30, 660, 7);
  ctx.fillRect(-330, 23, 660, 7);
  // Speed lines streaking past the banner.
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 7; i += 1) {
    const ly = -24 + i * 8;
    ctx.fillRect(-330 - ((age * 900 + i * 130) % 240), ly, 90, 2.4);
    ctx.fillRect(330 - ((age * 900 + i * 97) % 240) + 60, ly, 90, 2.4);
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 italic 34px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.technique.name, 0, 1);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawConfetti(ctx, state) {
  if (state.phase !== 'goal' && state.phase !== 'fulltime') return;
  let s = 987654;
  const rnd = () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  const colours = ['#f2c94c', '#e2483d', '#2f7fe0', '#ffffff', '#7be382'];
  for (let i = 0; i < 130; i += 1) {
    const x = rnd() * FIELD.width;
    const fall = (rnd() * 400 + state.time * (60 + rnd() * 90)) % (FIELD.height + 60);
    const sway = Math.sin(state.time * 3 + i) * 9;
    ctx.fillStyle = colours[i % colours.length];
    ctx.fillRect(x + sway, fall - 30, 5, 8);
  }
}

function panel(ctx, w, h) {
  ctx.fillStyle = 'rgba(6,10,18,0.62)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, SCREEN_X - w / 2, SCREEN_Y - h / 2, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  roundRect(ctx, SCREEN_X - w / 2, SCREEN_Y - h / 2, w, h, 16);
  ctx.stroke();
}

function drawTitle(ctx, state) {
  panel(ctx, 640, 448);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `900 58px ${FONT}`;
  ctx.fillText('TURBO TURF CUP', SCREEN_X, SCREEN_Y - 152);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `600 19px ${FONT}`;
  ctx.fillText('8-a-side arcade football — two halves, winner takes the cup', SCREEN_X, SCREEN_Y - 108);
  ctx.font = `500 16px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  const lines = state.touchHints
    ? [
      'Move: left stick      Sprint: SPRINT button',
      'Pass: tap PASS — hold PASS for a THROUGH ball into space',
      'Shoot: hold SHOOT to charge, release to fire',
      'Aim: tilt the stick up or down while charging your shot',
      'Lob / cross: LOB with the ball — slide tackle: LOB without it',
      'Keeper rush: hold RUSH to bring your keeper out (he stays AI)',
      'Switch: SWITCH      SPECIAL: the gold button, once TP is charged',
      'Meteor Breaker, Lightning Dash, Phantom Slide — only an',
      'Aegis Palm can stop a Meteor Breaker!',
      'Practice: tap SWITCH on this screen for the interactive tutorial',
      '',
      'Next: pick your team and match length on the setup screen.',
    ]
    : [
      'Move: WASD or arrow keys      Sprint: SHIFT (watch stamina)',
      'Pass: tap X for a pass — hold X for a THROUGH ball into space',
      'Shoot: hold SPACE to charge, release to fire',
      'Aim: hold W/S or ↑/↓ while charging to pick your corner',
      'Lob / cross: K with the ball — slide tackle: K without it',
      'Keeper rush: hold R while defending — he stays AI, you call him out',
      'Switch player: Q      Tackle: X near the carrier      Pause: P',
      'SPECIAL: press E with TP charged — Meteor Breaker shot, Lightning Dash,',
      'Phantom Slide. Only an Aegis Palm can stop a Meteor Breaker!',
      'Practice: press T for the interactive tutorial',
      '',
      'Next: pick your team and match length on the setup screen.',
    ];
  lines.forEach((line, i) => ctx.fillText(line, SCREEN_X, SCREEN_Y - 84 + i * 22));
  // Difficulty selector: the AI's pace, reactions and aim, chosen before kickoff.
  const diff = state.diff || 'pro';
  const mark = (key) => (diff === key ? '▶ ' : '   ');
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `800 17px ${FONT}`;
  const suffix = state.touchHints ? '  (tap SPECIAL to change)' : '  (keys 1 · 2 · 3)';
  ctx.fillText(`DIFFICULTY: ${mark('rookie')}ROOKIE   ${mark('pro')}PRO   ${mark('legend')}LEGEND${suffix}`, SCREEN_X, SCREEN_Y + 176);
  ctx.font = `800 22px ${FONT}`;
  const blink = Math.sin(state.time * 4) > -0.2;
  if (blink) ctx.fillText('PRESS ENTER TO KICK OFF', SCREEN_X, SCREEN_Y + 206);
}

/**
 * The match setup screen: pick your team (the CPU takes the other) and the match
 * length. `setupRow` is 0 for the team row, 1 for the length row.
 */
function drawSetup(ctx, state, setupRow) {
  panel(ctx, 640, 448);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `900 40px ${FONT}`;
  ctx.fillText('MATCH SETUP', SCREEN_X, SCREEN_Y - 168);

  // Row 0: team select — two kit cards, yours marked, the CPU's labelled.
  ctx.font = `800 17px ${FONT}`;
  ctx.fillStyle = setupRow === 0 ? PALETTE.gold : PALETTE.muted;
  ctx.fillText('YOUR TEAM', SCREEN_X, SCREEN_Y - 128);
  for (const t of [0, 1]) {
    const team = TEAMS[t];
    const w = 250;
    const h = 92;
    const x = SCREEN_X + (t === 0 ? -w - 14 : 14);
    const y = SCREEN_Y - 112;
    const mine = state.playerTeam === t;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = mine ? PALETTE.gold : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = mine ? 3 : 1;
    roundRect(ctx, x, y, w, h, 12);
    ctx.stroke();
    // A kit shirt swatch: body in the kit colour with the darker band.
    ctx.fillStyle = team.kit;
    roundRect(ctx, x + 18, y + 16, 44, 44, 8);
    ctx.fill();
    ctx.fillStyle = team.kitDark;
    ctx.fillRect(x + 18, y + 40, 44, 8);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 21px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(team.fullName, x + 76, y + 34);
    ctx.font = `700 14px ${FONT}`;
    ctx.fillStyle = mine ? PALETTE.gold : PALETTE.muted;
    ctx.fillText(mine ? 'YOU PLAY' : 'CPU', x + 76, y + 60);
    ctx.textAlign = 'center';
  }
  const dirWord = attackDir(state, state.playerTeam) === 1 ? 'RIGHT' : 'LEFT';
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `600 15px ${FONT}`;
  ctx.fillText(`You attack ${dirWord} in the first half — ends swap at half time.`, SCREEN_X, SCREEN_Y + 2);

  // Row 1: match length.
  ctx.font = `800 17px ${FONT}`;
  ctx.fillStyle = setupRow === 1 ? PALETTE.gold : PALETTE.muted;
  ctx.fillText('MATCH LENGTH', SCREEN_X, SCREEN_Y + 44);
  const keys = Object.keys(MATCH_LENGTHS);
  ctx.font = `800 19px ${FONT}`;
  const parts = keys.map((key) => {
    const entry = MATCH_LENGTHS[key];
    return `${state.matchLength === key ? '▶ ' : ''}${entry.label} ${entry.minutes} MIN`;
  });
  ctx.fillStyle = PALETTE.text;
  ctx.fillText(parts.join('      '), SCREEN_X, SCREEN_Y + 76);

  ctx.fillStyle = PALETTE.muted;
  ctx.font = `600 15px ${FONT}`;
  ctx.fillText(`Difficulty: ${(DIFFICULTY[state.diff] || DIFFICULTY.pro).label} (set on the title screen)`, SCREEN_X, SCREEN_Y + 116);
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `800 17px ${FONT}`;
  const help = state.touchHints
    ? 'SPECIAL: change team · SWITCH: change length'
    : '↑ ↓ choose row · ← → change · ENTER kick off';
  ctx.fillText(help, SCREEN_X, SCREEN_Y + 152);
  ctx.font = `800 22px ${FONT}`;
  if (Math.sin(state.time * 4) > -0.2) ctx.fillText('PRESS ENTER TO KICK OFF', SCREEN_X, SCREEN_Y + 192);
}

/**
 * The WE-style radar: a translucent pitch at the bottom centre with every player
 * as a team-coloured dot, keepers ringed in gold, the ball in white, and a gold
 * ring on the man under the human's control.
 */
function drawRadar(ctx, state) {
  const w = 216;
  const h = 116;
  const x = SCREEN_X - w / 2;
  const y = FIELD.height - h - 8;
  ctx.fillStyle = 'rgba(8,22,14,0.72)';
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 8);
  ctx.stroke();
  const px = (wx) => x + ((wx - PITCH.x) / PITCH.width) * w;
  const py = (wy) => y + ((wy - PITCH.y) / PITCH.height) * h;
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y);
  ctx.lineTo(x + w / 2, y + h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, 13, 0, Math.PI * 2);
  ctx.stroke();
  for (const p of state.players) {
    ctx.fillStyle = TEAMS[p.team].kit;
    ctx.beginPath();
    ctx.arc(px(p.x), py(p.y), 3.4, 0, Math.PI * 2);
    ctx.fill();
    if (p.role === 'GK') {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(px(state.ball.x), py(state.ball.y), 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  const c = state.controlled;
  if (c && !state.demo) {
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(px(c.x), py(c.y), 6.2, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawPhaseBanner(ctx, state) {
  ctx.textAlign = 'center';
  if (state.campBanner && state.time < state.campBanner.until) {
    ctx.fillStyle = '#e5534b';
    ctx.font = `900 44px ${FONT}`;
    ctx.fillText('GOAL CAMPING!', SCREEN_X, 172);
  }
  if (state.phase === 'restart' && state.restart) {
    const labels = { throwin: 'THROW-IN', corner: 'CORNER KICK', freekick: 'FREE KICK', goalkick: 'GOAL KICK' };
    ctx.fillStyle = 'rgba(244,247,251,0.92)';
    ctx.font = `800 26px ${FONT}`;
    ctx.fillText(`${labels[state.restart.type]} — ${TEAMS[state.restart.team].name}`, SCREEN_X, 118);
  }
  if (state.phase === 'goal') {
    const scorer = state.lastScorerTeam ?? 0;
    ctx.fillStyle = TEAMS[scorer].kit;
    ctx.font = `900 84px ${FONT}`;
    ctx.fillText('GOAL!', SCREEN_X, SCREEN_Y - 130);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 26px ${FONT}`;
    ctx.fillText(`${TEAMS[scorer].fullName} score!`, SCREEN_X, SCREEN_Y - 82);
  } else if (state.phase === 'kickoff' && state.time > 0.5) {
    ctx.fillStyle = 'rgba(244,247,251,0.85)';
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(state.half === 1 && state.clock < 1 ? 'KICK OFF' : 'BACK UNDERWAY', SCREEN_X, SCREEN_Y - 150);
  }
}

function drawTicker(ctx, state) {
  if (!state.feed || state.time > state.feedUntil || state.phase === 'goal') return;
  ctx.font = `600 15px ${FONT}`;
  const w = Math.min(560, ctx.measureText(state.feed).width + 44);
  const x = SCREEN_X - w / 2;
  const y = FIELD.height - 38;
  ctx.fillStyle = 'rgba(10,16,28,0.88)';
  roundRect(ctx, x, y, w, 27, 13);
  ctx.fill();
  ctx.fillStyle = PALETTE.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.feed, SCREEN_X, y + 14);
}

function drawEndPanel(ctx, state, halftime) {
  panel(ctx, 540, halftime ? 300 : 372);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `900 46px ${FONT}`;
  ctx.fillText(halftime ? 'HALF TIME' : 'FULL TIME', SCREEN_X, SCREEN_Y - (halftime ? 92 : 128));
  ctx.fillStyle = PALETTE.text;
  ctx.font = `800 40px ${FONT}`;
  ctx.fillText(`EMBER  ${state.score[0]} - ${state.score[1]}  WAVE`, SCREEN_X, SCREEN_Y - (halftime ? 28 : 64));
  ctx.font = `600 19px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  let verdict;
  if (state.score[0] === state.score[1]) verdict = halftime ? 'Level at the break — all to play for.' : 'Honours even. The cup is shared!';
  else if (state.score[0] > state.score[1]) verdict = halftime ? 'Ember lead at the break.' : 'EMBER FC WIN THE TURBO TURF CUP!';
  else verdict = halftime ? 'Wave lead at the break.' : 'WAVE FC WIN THE TURBO TURF CUP!';
  ctx.fillText(verdict, SCREEN_X, SCREEN_Y + (halftime ? 22 : -14));
  if (!halftime) {
    const possTotal = state.stats.possession[0] + state.stats.possession[1];
    const possHome = possTotal > 0 ? Math.round((state.stats.possession[0] / possTotal) * 100) : 50;
    const rows = [
      ['Shots', `${state.stats.shots[0]} - ${state.stats.shots[1]}`],
      ['Saves', `${state.stats.saves[0]} - ${state.stats.saves[1]}`],
      ['Possession', `${possHome}% - ${100 - possHome}%`],
    ];
    ctx.font = `600 17px ${FONT}`;
    rows.forEach(([label, value], i) => {
      const y = SCREEN_Y + 30 + i * 27;
      ctx.fillStyle = PALETTE.muted;
      ctx.textAlign = 'right';
      ctx.fillText(label, SCREEN_X - 18, y);
      ctx.fillStyle = PALETTE.text;
      ctx.textAlign = 'left';
      ctx.fillText(value, SCREEN_X + 18, y);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `800 20px ${FONT}`;
    if (Math.sin(state.time * 4) > -0.2) ctx.fillText('PRESS ENTER TO PLAY AGAIN', SCREEN_X, SCREEN_Y + 140);
  }
}

function drawTutTarget(ctx, state) {
  const t = state.tutorial.target;
  const pulse = 26 + Math.sin(state.time * 5) * 4;
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.arc(t.x, t.y, pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(242,201,76,0.35)';
  ctx.beginPath();
  ctx.arc(t.x, t.y, 7, 0, Math.PI * 2);
  ctx.fill();
}

function drawTutorial(ctx, state) {
  if (!state.tutorial) return;
  ctx.font = `700 16px ${FONT}`;
  const w = Math.min(760, ctx.measureText(state.tutorial.text).width + 48);
  const x = SCREEN_X - w / 2;
  const y = 92;
  ctx.fillStyle = 'rgba(10,16,28,0.9)';
  roundRect(ctx, x, y, w, 32, 16);
  ctx.fill();
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 1.4;
  roundRect(ctx, x, y, w, 32, 16);
  ctx.stroke();
  ctx.fillStyle = PALETTE.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.tutorial.text, SCREEN_X, y + 17);
}

/**
 * The WE-style broadcast camera: the view shows CAMERA.viewFraction of the
 * pitch's width and follows the ball with a velocity lookahead, clamped so the
 * frame never leaves the pitch (plus a small margin that takes in the boards).
 * Punch-ins (goal / hissatsu / big save) override target and zoom for a few
 * seconds, then the camera eases back to the follow. Pure state and math — the
 * simulation never reads it, and input is direction-only (keyboard/stick), so
 * no control is ever mapped through it. Node tests drive it directly.
 */
export const CAMERA = {
  viewFraction: 0.6, // of the pitch width visible at the base zoom
  lookahead: 0.35, // seconds of ball velocity the follow target leads by
  maxLead: 190, // world px cap on the lookahead
  margin: 60, // world px past the pitch lines the frame may include (the boards)
  ease: 5, // follow approach rate, per second
  punchEase: 7, // punch-ins settle faster than the follow drifts
};

/** The base zoom: FIELD.width screen px showing viewFraction of the pitch width. */
export function cameraBaseZoom() {
  return FIELD.width / (PITCH.width * CAMERA.viewFraction);
}

/** Clamp a camera centre so the view at `zoom` stays within the pitch + margin. */
export function clampCameraCenter(x, y, zoom) {
  const hw = FIELD.width / zoom / 2;
  const hh = FIELD.height / zoom / 2;
  const minX = PITCH.x - CAMERA.margin + hw;
  const maxX = PITCH.x + PITCH.width + CAMERA.margin - hw;
  const minY = PITCH.y - CAMERA.margin + hh;
  const maxY = PITCH.y + PITCH.height + CAMERA.margin - hh;
  return {
    x: minX > maxX ? CENTRE_X : Math.min(Math.max(x, minX), maxX),
    y: minY > maxY ? CENTRE_Y : Math.min(Math.max(y, minY), maxY),
  };
}

/** A fresh camera, centred on the centre spot at the base zoom (kickoff framing). */
export function createCamera() {
  const zoom = cameraBaseZoom();
  const c = clampCameraCenter(CENTRE_X, CENTRE_Y, zoom);
  return { x: c.x, y: c.y, zoom, tx: c.x, ty: c.y, tzoom: zoom, timer: 0 };
}

/** Punch in on a spot for a few seconds; `zoomMul` multiplies the base zoom. */
export function cameraPunchIn(cam, x, y, zoomMul, seconds) {
  cam.tx = x;
  cam.ty = y;
  cam.tzoom = cameraBaseZoom() * zoomMul;
  cam.timer = seconds;
}

export function updateCamera(cam, state, dt) {
  if (cam.timer > 0) cam.timer -= dt;
  if (cam.timer <= 0 || state.phase === 'kickoff' || state.phase === 'restart') {
    // Follow the ball, leading it a little in its direction of travel. At a
    // restart the ball sits on the set-piece spot, so the follow frames the set
    // piece; at kickoff it sits on the centre spot, so the half starts centred.
    const ball = state.ball;
    let leadX = ball.vx * CAMERA.lookahead;
    let leadY = ball.vy * CAMERA.lookahead;
    const lead = Math.hypot(leadX, leadY);
    if (lead > CAMERA.maxLead) {
      leadX = (leadX / lead) * CAMERA.maxLead;
      leadY = (leadY / lead) * CAMERA.maxLead;
    }
    cam.tx = ball.x + leadX;
    cam.ty = ball.y + leadY;
    cam.tzoom = cameraBaseZoom();
  }
  const target = clampCameraCenter(cam.tx, cam.ty, cam.tzoom);
  cam.tx = target.x;
  cam.ty = target.y;
  const k = 1 - Math.exp(-dt * (cam.timer > 0 ? CAMERA.punchEase : CAMERA.ease));
  cam.x += (cam.tx - cam.x) * k;
  cam.y += (cam.ty - cam.y) * k;
  cam.zoom += (cam.tzoom - cam.zoom) * k;
  // The eased centre is clamped too, so the frame can never drift outside.
  const here = clampCameraCenter(cam.x, cam.y, cam.zoom);
  cam.x = here.x;
  cam.y = here.y;
  if (cam.timer <= 0 && Math.abs(cam.zoom - cam.tzoom) < 0.002) cam.zoom = cam.tzoom;
  return cam;
}

/**
 * Draw everything for one frame. `screen` is SCREEN_TITLE, SCREEN_SETUP, SCREEN_PLAY
 * or SCREEN_OVER. `camera` is the broadcast camera ({x, y, zoom} in world
 * coordinates) applied to the world layers only — HUD and panels are always
 * drawn untransformed, so no screen element ever moves with the camera.
 */
export function drawWorld(ctx, state, screen, shakeX, shakeY, camera = null, setupRow = 0) {
  ctx.save();
  if (shakeX || shakeY) ctx.translate(shakeX, shakeY);
  if (camera && camera.zoom > 1.001) {
    ctx.translate(FIELD.width / 2, FIELD.height / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);
  }
  drawStadium(ctx, state);
  drawPitch(ctx);
  drawGoals(ctx);
  if (state.tutorial && state.tutorial.target) drawTutTarget(ctx, state);
  const sorted = [...state.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) {
    if (p.role === 'GK' && p.diveT > 0) {
      // A diving keeper stretches sideways toward the ball's line.
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.max(-1, Math.min(1, p.vy * 0.0012)));
      ctx.translate(-p.x, -p.y);
      drawPlayer(ctx, state, p);
      ctx.restore();
    } else {
      drawPlayer(ctx, state, p);
    }
  }
  drawBall(ctx, state);
  drawMarker(ctx, state);
  drawConfetti(ctx, state);
  ctx.restore();
  drawScoreboard(ctx, state);
  if (screen === SCREEN_PLAY && state.phase !== 'fulltime') drawRadar(ctx, state);
  drawLiveBug(ctx, state);
  drawTechniqueBanner(ctx, state);
  drawTicker(ctx, state);
  drawTutorial(ctx, state);
  drawPhaseBanner(ctx, state);
  if (screen === SCREEN_TITLE) drawTitle(ctx, state);
  if (screen === SCREEN_SETUP) drawSetup(ctx, state, setupRow);
  if (state.phase === 'halftime') drawEndPanel(ctx, state, true);
  if (state.phase === 'fulltime' || screen === SCREEN_OVER) drawEndPanel(ctx, state, false);
}
