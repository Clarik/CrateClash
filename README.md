# Crate Clash

A small 3D squad battle game that runs in your browser from local files. You lead one team, and the computer runs one or two rival teams. Crates parachute into the middle of the map. Carry them back, stack them on your base pad and turn the stack into new squad members, turrets, a tank or a rocket launcher. Destroy every enemy base to win.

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

## Before a match

The title screen sets up the match, and the game remembers your choices:

- **Team names and colours:** type a name for each team and click a colour. Eight colours are on offer and no two teams can share one; picking a colour another team wears swaps the two. An empty name uses the colour's name.
- **Rivals:** one AI team for a duel, or two for a three-way fight. In a duel the lone rival waits longer and wants a bigger edge before it attacks, since nobody else distracts it.
- **AI:** Easy, Normal or Hard. Hard aims better, thinks faster, attacks sooner and steals more; Easy shoots the nearest enemy and attacks late.

## What a stack builds

| Crates on the pad | You get |
| --- | --- |
| 1 | Rocket Launcher for the unit you control (10 rockets) |
| 2 | Trooper (blaster) |
| 3 | Grenadier (arcing grenades) |
| 4 | Heavy (minigun, more health) |
| 5 | Turret next to your base (up to 3) |
| 6 | Tank (cannon with arcing shells and a turret that turns on its own; can't carry crates) |

A pad holds up to 6 crates and a team can have up to 10 mobile units. You can steal the top crate from an enemy pad, and the AI teams will steal from yours once the match is under way.

## Rules worth knowing

- Each base has a gun on its roof that shoots at nearby enemies.
- A team that drops below 3 units gets a free trooper every 20 seconds. A team that is wiped out gets one straight away, unless it got one in the last 30 seconds.
- A team is out only when its base is destroyed. Your squad dying is not the end, but losing your base is.
- Your squad mates follow your order. Gather is the default: they collect crates and stack them on your pad, and rush home to defend when enemies get close. Only you press B to build.
- Units resting near their own base heal once they haven't been hit for 3 seconds.

## Weapons and counters

Every shot is a real projectile that flies, can miss and is stopped by rocks, mountains and hill crests. Grenades and tank shells fly in an arc and can drop over cover.

| Weapon | Good against | Weak against |
| --- | --- | --- |
| Blaster (trooper) | troopers | heavies, tanks, buildings |
| Grenades (grenadier) | buildings, groups | |
| Minigun (heavy) | troopers | tanks, buildings |
| Rocket Launcher | heavies, tanks, buildings | troopers |
| Tank cannon | heavies, tanks, buildings | troopers |
| Long Rifle | troopers at long range | buildings |
| Scattergun | anything up close | buildings |

## Special crates

- **Repair kit** (white with a green cross): drop it on your own pad to repair your base and heal nearby units. On an enemy pad it is just a crate.
- **Armory crate** (steel with yellow stripes): picking it up hands that unit a Long Rifle or a Scattergun with limited ammo.

## Terrain

- **Hills** are walkable high ground. Shooting from higher up gives more range and harder hits, and a hill crest blocks low shots from below. Climbing is slower.
- **Mountains** are walls: nothing walks or shoots through them, so they funnel the fighting between the bases.
- **Rocks** are low cover. A unit on a hill can shoot over them.

## The AI teams

The rivals size up the battlefield every few moments and decide what to do:

- **Gather, defend or attack:** they compare their army with each enemy's defence and only attack when they clearly outgun the target, picking whoever is weakest, most damaged or closest. A wave gathers at a rally point before it pushes in.
- **Call off:** a wave falls back when it is losing the fight, when too few of it are left, or when its own base is under attack.
- **Defend:** raiders near the base pull the nearest fighters home, sized to the threat.
- **Counter-build:** they build rockets and tanks against armour, heavies against swarms of troopers, and turrets when their base keeps getting raided.
- **Fight smart:** focus fire on one target, finish off the wounded, go for targets their gun counters, dodge incoming grenades and shells, climb hills for high ground, kite enemies that can't shoot as far, and take cover when hurt.
- **Retreat:** badly hurt units go home to heal and come back. Gatherers grab repair kits when their base is damaged and armory crates when they want a better gun.
- **Personalities:** in a three-way match the first rival is a raider that attacks sooner and steals more, and the second is a builder that turtles behind turrets before hitting hard.
## Tests

The game rules, terrain, the AI's choices, the team setup and a headless run of the browser code are covered by tests that run in Node 18 or later:

```
node --test
```

## Code layout

- `js/core` holds the game rules with no browser code: data tables, team setup, terrain, pathfinding, the world simulation and the AI.
- `js/render` draws the scene with Three.js.
- `js/ui` handles input, the HUD, the setup screen and sound.
- `js/main.js` ties it together with a fixed 60 Hz update loop.

Three.js is MIT licensed; its license is in `js/vendor/three.LICENSE`.
