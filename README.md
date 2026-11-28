# RIGA RP - City Life 🌆

A GTA-style open-world roleplay game set in Riga, Latvia. Runs entirely in the browser — pure HTML5 Canvas + vanilla JavaScript, no backend, no dependencies, no build step. Playable on PC and mobile.

## Play

Open `index.html` in any modern browser — the game is playable immediately after loading. Register a nickname + password (or play as guest); progress saves automatically to `localStorage`.

## Features

- **Living city** — 2D/2.5D map of Riga: the Daugava river with 3 bridges, Old Town (Rātslaukums, Melngalvju nams, Rīgas Doms, Rīgas pils), parks (Vērmanes dārzs, Esplanāde, Brīvības piemineklis), hospitals, police & fire stations, traffic lights, crosswalks, day/night cycle.
- **Traffic & life AI** — cars drive on lanes, obey lights, avoid collisions; pedestrians wander sidewalks; police patrol and chase/arrest by wanted stars (1–5); ambulances auto-dispatch when you're low on health; random fires fought by NPC firefighters.
- **Any vehicle drivable** — sedans, sports cars, taxis, buses, police cars, ambulances, fire trucks, motorcycles. Enter with `E` / CAR button; brake, handbrake, honk.
- **Business economy & territory war** — 16 capturable shops and banks. Capture (pay the price), earn passive income every 60 s, defend your businesses from AI gang attacks ("YOUR BUSINESS UNDER ATTACK"), or attack gang-owned ones to steal them.
- **Robbery rule** — robbing takes the whole till at once, stops that business's passive income until it is recaptured, and starts a 10-minute robbery cooldown.
- **6 jobs** — Taxi driver, Policeman, Paramedic, Firefighter, Gangster, Businessman — each with its own missions and salary.
- **6 characters** — different looks and starting Speed / Strength / Driving stats.

## Controls

| Action | PC | Mobile |
|---|---|---|
| Move / steer | WASD or arrows | left joystick |
| Run / brake | `Shift` / `Space` | RUN button |
| Enter / exit vehicle | `E` | CAR button |
| Attack / spray water | `J` or mouse click | ATTACK button |
| Capture business | `B` near a business | CAPTURE button |
| Rob business | `B` menu → ROB | ROB button |
| Honk | `H` | HORN button |
| Pause / menu | `Esc` | ☰ button |

## Tech

- Pure HTML5 Canvas 2D rendering with view culling, 2.5D extruded buildings and a prerendered minimap
- Vanilla ES6, split into `game.js` … `game4.js` (shared top-level scope via plain `<script>` tags)
- `localStorage` persistence (accounts, wallet, bank, level, owned businesses, wanted level, position)
- WebAudio-based sound effects, no assets to download
