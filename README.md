# RIGA RP - City Life 🌆

A GTA-style open-world roleplay game set in Riga, Latvia. Runs entirely in the browser — pure HTML5 Canvas + vanilla JavaScript, no backend, no dependencies, no build step. Playable on PC and mobile.

## Play

Open `index.html` in any modern browser — the game is playable immediately after loading. Register a nickname + password (or play as guest); progress saves automatically to `localStorage`.

## Features

- **Whole Latvia map (4000×3000)** — drive from Riga to any city: RĪGA (capital, center — Central Station, Vecrīga, Rīgas Pils, Central Market, Brīvības iela, Daugava with bridges), JŪRMALA (beach, Jomas iela), LIEPĀJA, VENTSPILS (ports), JELGAVA, DAUGAVPILS, RĒZEKNE, VALMIERA, plus Cēsis, Kuldīga, Talsi, Tukums, Saldus, Ogre. Connected highways with Latvian road signs, Baltic sea + Gulf of Riga coasts, Jurmala beach, railways with trains running between cities (trains never leave the rails).
- **Central Station spawn** — you always start in front of Rīgas Centrālā Stacija (x2000, y1500) facing the camera, with 8 vehicles parked right next to you. The minimap shows all of Latvia with city names.
- **Living city** — 2D/2.5D streets: the Daugava river with bridges, Old Town (Rātslaukums, Melngalvju nams, Rīgas Doms, Rīgas pils), parks, hospitals, police & fire stations, traffic lights, crosswalks, day/night cycle.
- **Traffic & life AI** — cars drive on lanes, obey lights, avoid collisions; pedestrians wander sidewalks; police patrol and chase/arrest by wanted stars (1–5); ambulances auto-dispatch when you're low on health; random fires fought by NPC firefighters.
- **Any vehicle drivable** — sedans, sports cars, taxis, buses, police cars, ambulances, fire trucks, motorcycles. Enter with `E` / CAR button; brake, handbrake, honk.
- **Business economy & territory war** — 16 capturable shops and banks. Capture (pay the price), earn passive income every 60 s, defend your businesses from AI gang attacks ("YOUR BUSINESS UNDER ATTACK"), or attack gang-owned ones to steal them.
- **Robbery rule** — robbing takes the whole till at once, stops that business's passive income until it is recaptured, and starts a 10-minute robbery cooldown.
- **6 jobs** — Taxi driver, Policeman, Paramedic, Firefighter, Gangster, Businessman — each with its own missions and salary.
- **8 characters** — built from player-provided PNG sprite art (`assets/characters/`): skins A–H (Boy Orange, Boy Mohawk Green, Man Bald, Old Man, Girl Red Hair, Girl Ponytail, Girl Brown Hair, Girl Blonde Bun), each exactly 32×48. Front/side/back direction views with mirrored side for left movement, code-driven walk animation (frame switching + bobbing, no GIF), 4 clothes variants (A striped, B orange jacket, C medic with red cross, D police) — police/paramedic jobs auto-equip their uniform. Change skin + clothes anytime from the pause menu.
- **Car shops & tuning salons** — 4 car shops (Rīga next to Central Station, Daugavpils, Liepāja, Jelgava) sell 7 cars with EUR prices; bought cars become owned and spawn in the shop garage. 5 tuning salons (Rīga, Jūrmala, Daugavpils, Liepāja, Jelgava): drive your OWN car into the zone and press `E` — full repaint (24 colors, metallic/matte, separate roof color), 5 wheel styles, 3 spoilers + none, sport bumpers, neon underglow, window tint, sport exhaust, suspension, and 9 vinyls (stripes, flames, skull, Latvian flag, number, camo...) drawn ON TOP of the car image. Own picture? Call `uploadVinyl(file)`. Tuning saves to your profile and other players see your paint + tuning + vinyl online. Job cars cannot be tuned.
- **Real estate & garages** — 8 properties across Latvia: apartments in Rīga (€6000), Jūrmala, Daugavpils, Liepāja (1 garage slot each), houses in Rīga, Jelgava, Valmiera (3 slots) and a Jūrmala sea-side villa (€30000, 5 slots). Stand at the door and press `E` to buy with game money, enter the house to restore health, switch respawn between HOME and Rīga Central Station, or sell for a 60% refund. Owned properties show your nickname on the map and green markers on the minimap. Garage menu (pause → GARAGE) lists every owned car with tuning summary, fuel and condition bars — SPAWN near the house, RETURN TO GARAGE, REPAIR (€5/pt) and REFUEL (€1.5/%). With a garage your cars are always stored safely (auto-return on exit/death/arrest); with NO garage a car stays exactly where you left it and an orange “Your car” marker on the minimap shows its last position. Owned cars burn fuel while driving and lose condition in crashes — out of fuel blocks the throttle, bad condition caps top speed.
- **World chat + private chat (Step 6.5)** — «Чат / Čats» button on the top HUD (always visible): click it or press `T` to open the 400×500 chat window bottom-left with two tabs — «Мировой / Pasaule» (all players, `[14:22] aleks: привет`, last 50 messages, yellow system messages like «leks зашёл в игру / купил дом», 1 message/second anti-spam, profanity → ***) and «Приватный / Privāts» (live online player list with green dots, click a name for a separate conversation per player, `You -> aleks:` format, 🚫 Block button, offline players stay grey but messages wait for them). New messages while closed blink the top button red with an unread counter, e.g. «Чат (3)». Private history persists in localStorage per account and survives reloads. Works offline too: bots sit in the player list and answer «Привет!». UI in Latvian + Russian, fits phone screens, keyboard opens on tap.
- **Admin map editor (Step 7)** — «Админ / Admin» button on the start screen next to «Играть»: log in (default `admin` / `admin123`, changeable in editor Settings; wrong password shows red «Неверный пароль») and the game opens straight in EDITOR MODE — normal players never see it, and `F1` toggles Play ↔ Editor. Top bar: Сохранить / Загрузить / Очистить / Выход, live map size and «Расширить карту» (+500 px per click up to 8000×6000, new land = grass; saved maps sync to the server + localStorage so every player sees them on reload). Left panel, 6 categories in Latvian + Russian: ДОРОГИ/CEĻI (straight/turn/cross/T roads, highway, bridge, sidewalk, zebra, parking, railway), ДОМА/MĀJAS (17 buildings incl. bank, shops, hospital, police, garage), РЕЙСЫ/MARŠRUTI (train/tram/bus/trolleybus routes by click-points with editable stops), ПРИРОДА/DABA (river with width slider, lake, oaks, pines, benches, lamps, playground...), ТРАНСПОРТ/TRANSPORTS (any Step-2 vehicle as parked / traffic bot / job vehicle, incl. 3-wagon tram and 4-wagon train) and МИССИИ/MISIJAS (bank robbery, delivery, taxi, race, police chase points with reward €, time limit and car requirement — press `E` at the start point to run one). Right panel edits the selection (name, X/Y, angle, size, colour, price/owner for buildings, route point list, mission fields) with Копировать / Удалить / Повернуть / ± buttons. LMB place/select, RMB delete (with confirm), drag to move or pan camera, wheel zoom, Ctrl+Z/Y undo-redo, grid + snap toggles. Every placed object has real collision, shows on the minimap, and panels collapse on phones.
- **Optional online sync** — define `window.SUPABASE_URL` + `window.SUPABASE_ANON_KEY` (and create the `riga_players` + `riga_chat` tables) to broadcast skin, clothes, direction, position, walking state **and the car you're driving**; other players are drawn with the exact same sprites and nickname above the head. Chat with `T`. Online player count in the HUD. If no server is configured (or it's down) the game still works fully offline: 6 simulated players (bots) walk the cities, chat echoes locally — never a black screen.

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
| Chat | `T` | — |
| Pause / menu | `Esc` | ☰ button |

## Tech

- Pure HTML5 Canvas 2D rendering with view culling, 2.5D extruded buildings and a prerendered minimap
- Vanilla ES6, split into `game.js` … `game5.js` (shared top-level scope via plain `<script>` tags)
- `localStorage` persistence (accounts, wallet, bank, level, owned businesses, wanted level, position)
- WebAudio-based sound effects, no assets to download
