# Turbo Turf Cup

A 2D arcade soccer game built with vanilla HTML5 Canvas and JavaScript — no
frameworks, no build step. Pick your team, pick your match length, and play a
full match with official restarts, fouls, free kicks, and special
"hissatsu" techniques.

**Play it:** open `game/index.html` in a browser, or serve the folder with any
static file server.

## Features

- **Team select** — Ember FC or Wave FC, each with its own identity
- **Match lengths** — Short (2 min), Normal (4 min), or Long (6 min), plus
  injury time
- **Full match flow** — kickoff, throw-ins, corners, goal kicks, fouls and
  free kicks, in the spirit of classic Winning Eleven on the PS1
- **Goalkeeper AI** — the keeper is always AI-controlled (positioning, saves,
  distribution, and a rush command); player switching never lands on him
- **Hissatsu techniques** — cinematic special shots with camera punch-ins for
  techniques, goals, and big saves
- **Broadcast camera** — follows the ball across a full-size pitch, with a
  radar minimap
- **Anti-camping rule** — an outfield player may not stay in the opponent's
  penalty box for more than 3 seconds while the ball is elsewhere; the
  violation gives the defending team a free kick
- **Controls** — pass, through ball, shoot, lob/cross, sprint, slide tackle,
  player switch, and keeper rush; touch controls on mobile

## Tech

- Vanilla JavaScript modules under `game/src/` (world simulation, rendering,
  input, audio, configuration)
- Deterministic world model with an automated test suite
  (`tests/world.test.mjs`, 119 checks)
- AI-vs-AI balance testing: tuned to roughly 5 goals and 12 shots per match

## Run the tests

```sh
node tests/world.test.mjs
```

## About

Built by Obie Arma and submitted to the make.fun "best soccer game" bounty
competition in December 2026 (entry v10). The game itself is fully in English.
