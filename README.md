# Crate Clash

A small 3D squad battle game that runs in your browser from local files. Three teams share one arena: you lead Blue, and the computer runs Red and Gold. Crates parachute into the middle of the map. Carry them back, stack them on your base pad and turn the stack into new squad members, turrets, a tank or a rocket launcher. Destroy both enemy bases to win.

## Play

Double-click `index.html`. No install, no server and no internet connection are needed (Three.js is included in `js/vendor`).

| Key | Action |
| --- | --- |
| W A S D | Move |
| Mouse, left click (hold) | Aim and shoot |
| E or right click | Pick up or drop a crate |
| B | Build from your pad (stand on it) |
| Tab or Q | Switch to another squad member |
| 1 2 3 4 | Squad order: follow, defend, attack, gather |
| Mouse wheel | Zoom |
| M | Sound on or off |
| H | Show or hide the controls panel |
| P or Esc | Pause |

## What a stack builds

| Crates on the pad | You get |
| --- | --- |
| 1 | Rocket Launcher for the unit you control (10 rockets) |
| 2 | Trooper (blaster) |
| 3 | Grenadier (arcing grenades) |
| 4 | Heavy (minigun, more health) |
| 5 | Turret next to your base (up to 3) |
| 6 | Tank (cannon, can't carry crates) |

A pad holds up to 6 crates and a team can have up to 10 mobile units. You can steal the top crate from an enemy pad, and the AI teams will steal from yours once the match is under way.

## Rules worth knowing

- Each base has a gun on its roof that shoots at nearby enemies.
- A team that drops below 3 units gets a free trooper every 20 seconds. A team that is wiped out gets one straight away, unless it got one in the last 30 seconds.
- A team is out only when its base is destroyed. Your squad dying is not the end, but losing your base is.
- Your squad mates follow your order. Gather is the default: they collect crates and stack them on your pad, but only you press B to build.

## The AI teams

Red and Gold gather crates, build whenever their stack is worth it, keep defenders near home, and send attack waves that meet at a rally point before pushing into a base. Each wave targets the closest, most damaged or smallest enemy, with a slight lean toward you, so Red and Gold fight each other as well as you.

## Tests

The game rules, pathfinding, AI and a headless run of the browser code are covered by tests that run in Node 18 or later:

```
node --test
```

## Code layout

- `js/core` holds the game rules with no browser code: data tables, pathfinding, the world simulation and the AI.
- `js/render` draws the scene with Three.js.
- `js/ui` handles input, the HUD and sound.
- `js/main.js` ties it together with a fixed 60 Hz update loop.

Three.js is MIT licensed; its license is in `js/vendor/three.LICENSE`.
