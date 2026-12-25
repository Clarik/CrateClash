# Crate Clash

A small 3D squad battle game that runs in your browser from local files. You lead one team against one to three AI teams, or sit back and watch the AI teams fight each other. Crates parachute into the middle of the map. Carry them back, stack them on your base pad and turn the stack into new squad members, turrets, a tank or a rocket launcher. Destroy every enemy base to win.

## Play

Double-click `index.html`. No install, no server and no internet connection are needed (Three.js is included in `js/vendor`).

The game screen starts **simple**: each team's name and base health at the top left, a small map of the arena at the top right (a red ring on it means your base is being hit), your unit (health, gun, squad order) at the bottom left, and your pad, your build list and the troop bar at the bottom. Only messages about you show. Pick **Screen: Detailed** under More options to bring back team plans and scores, the order buttons, the bigger map and every message.

A one-line **shortcut bar** along the bottom of the screen lists the main keys (on the simple screen just move, shoot, carry, build, build list and help), and a yellow **tip** just above it tells you what you can do right now ("E pick up the crate", "B build a Heavy", "F stab with your knife", "Step back! The boss is about to stomp"). Press **H** for the full help panel and **K** to hide the bar. When you add a build to your list (keys 1 to 7) a short line says what that troop is and what it is good at, and the help panel lists all seven.

**Auto aim:** on by default. Your gun turns to the closest enemy it can reach and see, and fires by itself, so you can focus on moving; a yellow ring on the ground shows its target. It picks units first, then a base, waits a quarter of a second before firing at a new target, and leads moving targets only as much as the AI does, so enemies can still dodge. In Boss Raid it holds fire when an ally is in the way, and with nobody in reach you face the way you walk. Hold the mouse button to aim yourself, or press **I** (or use ⚙ Settings) to turn it off. Is it too strong? In 40 simulated duels against Normal AI, a simple player bot that only steers (it stays with its squad, keeps the build list going and never aims) knocked out about 0.7 units a minute with auto aim and won 10; the same bot aiming like a person (a little late and up to a metre off) knocked out 0.3 a minute and won 7, and a team run entirely by the AI won 13. So auto aim helps a lot with shooting but does not out-play the AI.

**Music and Settings:** quiet background music plays, made by the game itself (no music files): calm on the menus, a steady beat in battle and harder and faster while the Boss Raid boss is up. Browsers only allow sound after your first click or key press, so the title screen says so until then, and any click starts it. The **⚙ Settings** button on the title screen (and on the pause screen) has sliders for the music and the sound effects and a box to mute everything; the game keeps them for next time, and **Back**, **Esc** or **Enter** returns. During a match **U** turns the music off and on and **M** mutes everything.

| Key | Action |
| --- | --- |
| W A S D | Move |
| Mouse, left click (hold) | Aim and shoot yourself (or swing a sword or hammer); with auto aim on, holding the button takes over from it |
| I | Auto aim on or off (also in ⚙ Settings) |
| F | Stab with your knife: locks on to the nearest enemy in front and lunges a step to reach it |
| E or right click | Pick up or drop a crate |
| B | Build from your pad (stand on it) |
| Tab or Q | Switch to another squad member |
| Click a troop at the bottom | Add it to your build list; click it on the list to take it off |
| 1 to 7 | Add a build to your build list (by crate count: 1 Rocket Launcher ... 6 Tank; 7 is the Medic, for 3 crates) |
| ~ (the key left of 1) | Take the first build off your build list |
| Shift + 1 2 3 4 | Squad order: follow, defend, attack, gather (or click the order buttons) |
| Mouse wheel | Zoom |
| M | All sound on or off |
| U | Music on or off (volumes in ⚙ Settings) |
| H | Show or hide the help panel (how to play, every key, weapons, Boss Raid) |
| K | Hide or show the shortcut bar |
| P or Esc | Pause menu (a match you are playing also pauses when you switch to another window or tab) |
| R | Restart the match with the same setup (asks first) |
| T | Leave the match and go back to team setup (asks first) |

## Before a match

The title screen sets up the match, and the game remembers your choices. Up front, one labelled row each, you pick play or watch, the game, how many rivals and the map. Under More options the teams are a small table (name, colour, AI plan), each row striped in its team's colour, followed by the AI level, disasters and screen rows. In a small window the setup scrolls inside its card. Everything else sits under **More options** with sensible defaults, and while it is folded a short line beside it lists anything you changed (for example "AI hard · Disasters on"). The **◂ Back** button at the bottom of More options (or **Esc**) folds it away again.

Up front:

- **Play or watch:** play your team, or pick **Watch the AI** and every team is run by the AI (see below).
- **Game:** **Versus** (every team for itself), **Boss Raid** (every team against one giant boss, see below) or **Endless War** (no winner and no end, see below).
- **Rivals:** one AI team for a duel, two for a three-way fight or three for a four-way fight. In a duel the lone rival waits longer and wants a bigger edge before it attacks, since nobody else distracts it. With four teams crates come a little faster.
- **2 vs 2** (Versus): you and an AI ally (the first AI team, whose base is next to yours) against the other two AI teams. Allies' shots and swings pass through each other, nobody takes crates from an ally's pad, and the team panel shows every team's troops as icon and count. When one team's base falls, its squad joins its ally (your own unit stays yours until it is knocked out). A side wins when both enemy bases have fallen. Watching the AI can run 2 vs 2 too. In simulation an AI-only 2 vs 2 lasts about 7 minutes; with the player's side run by the AI it was won 18 times and lost 20 (of 40), and with the steering bot above and auto aim, 10 of 30.
- **Map:** one of four arenas, or Random for a different one each match (see Environments).

Under More options:

- **Team names and colours:** type a name for each team and click a colour. Eight colours are on offer and no two teams can share one; picking a colour another team wears swaps the two. An empty name uses the colour's name.
- **Plan for each AI team:** click the button at the end of an AI team's row to pick its plan, or leave it on Random plan for a different one each match (plans are listed under The AI teams).
- **Disasters:** On or Off (Off by default). See Disasters below.
- **AI:** Easy, Normal or Hard (in Boss Raid this row reads **Boss** and sets how tough the boss is instead). Hard aims better, thinks faster, attacks sooner and steals more; Easy shoots the nearest enemy and attacks late.
- **Screen:** Simple (default) or Detailed, as described under Play.

**Reset setup to defaults** (asks first, inside More options) puts everything back to the start.

## Environments

| Map | What is different |
| --- | --- |
| Green Hills | Grassy hills and a few mountains: the all-round map, with high ground near the middle. |
| Dust Canyon | Canyon walls split the arena into lanes with narrow passes, and a tall mesa sits in the middle. Shots can't cross the walls, so flanking pays. |
| Frostbite Pass | Pine groves block sight and paths. Deep snow drifts slow everyone down and the frozen pond in the middle is fast to cross. |
| River Crossing | A river cuts the arena in two. Bridges cross it quickly, the shallow ford in the middle is slow, and shots fly over the water. |

## Watching the AI

Pick **Watch the AI** on the title screen and press Watch. Every team is AI-run, the scoreboard at the top left shows each team's base health and units (pick Screen: Detailed for each team's plan, mood and knockouts), and the feed reports what every team does.

| Key | Action |
| --- | --- |
| 1 2 3 4 | Game speed 1x, 2x, 4x, 8x |
| Space | Hold the match, or carry on |
| Tab or Q | Follow the next team still in the match |
| F | Follow the action (the camera finds the biggest fight) |
| W A S D or arrows | Free camera |
| Mouse wheel | Zoom |
| P or Esc, R, T | Menu, restart, back to team setup |

After 10 minutes a watched match goes into overtime: every base loses a little health each second and the AI teams attack more readily, so a match always ends, usually within about 16 minutes. The end screen names the winner and has a row for each team: its plan, how its base did, and units knocked out, lost and built.

## Disasters

Turn **Disasters** on under More options on the setup screen and random weather and earthquakes hit the battle. They work in Versus, Boss Raid and when you watch the AI.

- **Timing:** the first one comes 50 to 80 seconds in, then one every 55 to 85 seconds after the last ends. A bar at the top of the screen warns you 5 seconds ahead ("Earthquake in 4 s"), then shows what is happening and how long is left. Each one lasts 20 to 30 seconds, and the same kind never comes twice in a row.
- **Rainstorm:** everyone walks at about four fifths of their speed, shots spread wider and units and base guns can only see 13 units away.
- **Thick fog:** sight drops to 8 units for every unit and base gun, AI included, so fights start closer and flanks go unseen.
- **Lightning storm:** a bolt lands every 1 to 2 seconds, often right on a unit or a crate. A yellow circle shows where 1.5 seconds before it hits. A bolt deals 60 damage to every unit in the circle (bases take 40) and smashes any crate there, loose, carried or the top crate of a pad stack. The AI steps out of a circle once it sees it.
- **Earthquake:** the camera shakes and every second each unit takes a little damage and each base a little more. Loose crates slide about, carriers sometimes drop what they hold, and a pad stack of two or more sometimes loses its top crate, which lands beside the pad for anyone to grab.
- **Fair to all:** disasters never pick a side. Your units, your crates and your base are hit just like everyone else's.

- **In Boss Raid** the boss suffers too: a bolt that hits it takes 2 percent of its health, each earthquake jolt a little more, rain slows it and fog shortens how far it lobs shells and rockets.

How much do they matter? In AI-only matches on Normal (same seeds, with and without disasters), disasters directly knocked out about 2 percent of the units lost and finished off a base in 2 of 52 matches. They change the course of a match more than that suggests, through lost crates, toppled stacks and fights that start in the fog: the winner changed about 1 match in 5 more often than a tiny random nudge alone changes it. Match length stayed about the same. Boss Raid gets harder: AI-only raids were won about 5 to 7 times in 10 with disasters on, against 6 to 8 without, because storms and quakes wear down allied bases and squads that are already close to losing.

## Endless War

Pick **Endless War** on the title screen for a battle that never ends: no winner, no loser, just fighting for as long as you like. You can play it or watch the AI, with any map, any number of rivals and disasters on or off.

- **Bases come back:** a base that is knocked out goes offline for 20 seconds (its gun is quiet and it can't be hit), then comes back at full health with a 15-second shield and 2 fresh troopers. The shield stops a team camping outside from knocking it straight back down.
- **Backup when attacked:** a base that takes damage sends out 2 troopers, at most once every 20 seconds (in place of the 75/50/25% backup of the other modes).
- **Unit cap:** backup never takes a team past 20 units, so long sessions stay smooth.
- **Score:** the scoreboard keeps a running count for each team: knockouts, bases knocked out and units built. Press **T** (or pause with Esc) to go back to the setup screen when you are done.

In simulation, 40-minute AI-only sessions on every map kept going with no more than 12 units on a team, steady memory use, and no team knocking another's base out over and over.

## Boss Raid

Pick **Boss Raid** on the title screen. You and the AI teams (your **Allies**, one to three of them) are on the same side against the **Junk Titan**, a giant scrap robot. Everyone else is still a bot: it's you and the AI, no other players. You can also watch a raid with every team AI-run.

- **The build-up:** the boss walks into the middle of the map after 75 seconds. A bar at the top of the screen counts down, then shows its health.
- **What it does:** it hunts whoever has hurt it most lately, a unit, you or a base, with a dash of chance so you can never be sure who is next. A red marker hangs over its target, and the top bar and the feed say when it is hunting you. It walks around rocks, walls and bases (it is tall enough to wade the river, slowly), lobs mortar shells at its target and at the biggest crowd, and stomps anything close after a short wind-up: it crouches and a red circle appears on the ground, so step back.
- **Surprise moves:** every 3 to 7 seconds, in no set order and never the same move three times running, it does one of these. Each shows a red warning on the ground for a second first, and the AI steps out once it notices. **Charge:** a red lane, then it rams down it, knocking aside anyone in the way, until it hits a wall or a base. **Leap:** it jumps onto its target and lands in the marked circle. **Roam:** it jumps somewhere new on the map. **Shell rain** (from two thirds of its health): a string of shells round its target, each landing a second after its circle shows.
- **Phases:** below two thirds of its health it adds rocket salvos and starts calling scrap drones. Below one third it moves faster and calls drones more often. After 12 minutes it is enraged and attacks faster still.
- **Health:** grows with the number of teams, a little faster than the count, because every extra team brings more guns and gives the fight more time: 11,500 with two teams, 22,000 with three and 52,000 with four on Normal. Easy and Hard change its health and damage.
- **Friendly fire:** in a raid your bullets, shells, grenades and splash hurt your allies' units and bases, and theirs hurt yours. Your own squad is always safe. The AI allies hold fire and step sideways when an ally is in the line of fire or next to where a grenade or shell would land, but a unit walking into a blast still gets hit. The feed tells you when someone hits an ally, and the end screen counts the units knocked out by allies, team by team.
- **Winning and losing:** you win when the boss falls and lose only when every base has fallen. If your base falls first, you lose your pad and your backup troopers, but you keep the units you have and fight on beside your allies (and if your squad is wiped out too, the camera follows the fight). AI teams that lose their base send everything they have left at the boss. A watched raid ends the same way.
- **No stealing:** in a raid nobody takes crates from an ally's pad.
- **Base smash and boredom:** if nobody has hurt it for 10 seconds it loses interest in the troops and turns on a base. And as one of its surprise moves it leaps at a base: a red circle marks where it will land, a second ahead, and the landing takes a big bite out of that base. This is how a raid can be lost: chasing troops alone it would rarely reach a base.
- **Everyone joins in:** once the boss is up, units with nothing else to do (no crate to fetch) go and fight it instead of walking around the base.
- **Roster:** the team panel shows what each team has right now, as a troop icon and a count (🪖 troopers, 💣 grenadiers, 🛡️ heavies, 🧪 medics, 🗼 turrets, 🚜 tanks); a type with none left drops out.
- **Healing waits for the boss:** before the boss arrives only plain crates and armory weapons fall; repair kits start once it is in.

In simulation on Normal (v4.10), AI-only raids were won about 3 times in 4 with two teams (61 of 80, with the boss at 11,500 health; at 11,000 it was 64 of 80 and at 12,000 52 of 80), 13 in 20 with three and 14 in 20 with four. Before the base smash (v4.8) almost every raid was won. Earlier versions measured Easy as always won and Hard as won about half the time. With the AI's care about friendly fire, allies cause about 4 to 9 percent of the units lost in a raid (more with four teams crowding the boss); without it, closer to a quarter.

## What a stack builds

| Crates on the pad | You get |
| --- | --- |
| 1 | Rocket Launcher for the unit you control (10 rockets) |
| 2 | Trooper (blaster) |
| 3 | Grenadier (arcing grenades) |
| 4 | Heavy (minigun, more health) |
| 5 | Turret next to your base (up to 3) |
| 6 | Tank (cannon with arcing shells and a turret that turns on its own; can't carry crates) |
| 3, from the build list | Medic (key **7**; throws healing acid; can't carry crates) |

**Medic.** Three crates make a Grenadier, so a Medic is built from your build list: press **7**, and a squadmate builds it once the pad has 3 crates (or press B yourself with exactly 3 on the pad while the Medic is first on the list). It lobs a flask over walls that bursts into a green puddle for 4 seconds. Friends in it, allied teams in Boss Raid and 2 vs 2 included, get 20 health at once and 10 a second after that; enemies are stung for about 24 in all, armor for less; bases feel nothing, and puddles on top of each other do not add up. The Medic stays behind the fighters, goes to whoever is hurt most and never leads an attack. Switch to it with Tab to throw where you click; with auto aim on it throws at hurt friends first (a green ring shows who). AI teams build one too when their squad is hurt, two for a big squad. In equal-cost fights a Medic is worth about as much as a Grenadier: more beside tanks and heavies, less with only troopers. With medics AI duels end a little sooner (5.3 minutes on average, 6.1 without, 96 duels each), and each side still wins about half.

**Build list.** The troop bar at the bottom of the screen has a picture of everything you can build, with its key and its cost in crates (the small squares). Click a troop, or press its key 1 to 7, to line up builds, for example 2 2 4 for two troopers and then a heavy. The list holds six and shows as small pictures above the troops, the next one outlined in your colour. Click one to take it off. A troop is dimmed while it can't be built or the list is full, and the outlined troop is what your pad makes right now. When your pad has enough crates for the first item, the nearest free squadmate walks over and builds it from the top of the stack (any extra crates stay), and the list moves on. **~** takes the first item off too. If the first item can't be built yet (squad full, no turret room), the pad card says why. A full pad (6 crates) builds itself the moment the sixth crate lands, with nobody needing to walk over: it makes the first item on your list, or else the biggest thing you have room for (a tank, then a turret, and with a full squad a Rocket Launcher handed to the nearest squadmate, or a refill of their rockets). You can still press B yourself at any time.

A pad holds up to 6 crates and a team can have up to 10 mobile units. You can steal the top crate from an enemy pad, and the AI teams will steal from yours once the match is under way.

## Rules worth knowing

- Each base has a gun on its roof that shoots at nearby enemies.
- A base has half the health in a normal match that it has in Boss Raid, so a one-on-one match is usually decided in about 5 to 8 minutes now that bases call backup (see below; three-way fights about 10). In a raid the bases need the extra health to hold off the Titan.
- **Base backup:** each time a base falls to 75%, 50% and 25% of its health, 2 troopers come out of it, so up to 6 per match. They arrive as veterans, rank 1 at 75% and 50% and rank 2 at 25%, so they can stand up to the attackers' veterans (in Endless War, backup arrives at rank 1, or rank 2 once the base is at a quarter or less). Each mark calls backup once; repairing the base does not bring it back. Every team gets it, in Versus and Boss Raid. In AI duels it made matches longer (about 7 minutes on average, up from about 6) and gave the team that fell behind a slightly better chance of coming back (about 1 in 7 duels, up from 1 in 12). It makes Boss Raid easier too: AI-only raids on Normal were won about 8 to 9 times in 10 with backup, up from 6 to 8.
- **Veterans:** troopers, grenadiers, heavies and medics (the units built from 4 crates or fewer, yours included) rank up by knocking out enemy units: rank 1 at 2 knockouts, rank 2 at 5 and rank 3 at 10. Each rank adds 15% of the unit's health (healed at once) and 15% to its damage, and gold chevrons over its head show the rank. Turrets and tanks never rank up. A veteran loses its rank when it is knocked out. Knocking out an ally in Boss Raid never counts, but the boss's drones do. In AI duels about 8 units a match reach rank 1, about 1 reaches rank 2 and rank 3 is rare; matches stayed about 7 minutes and the team that fell behind still came back about 1 in 8 to 9 times, the same as before (144 duels each).
- A team that drops below 3 units gets a free trooper every 20 seconds. A team that is wiped out gets one straight away, unless it got one in the last 30 seconds.
- A team is out only when its base is destroyed. Your squad dying is not the end, but losing your base is.
- Your squad mates follow your order. Gather is the default: they collect crates and stack them on your pad, and rush home to defend when enemies get close. They build what is on your build list; anything else is yours to build with B, and a full pad builds itself.
- **Follow** keeps about a fifth of your squad (at least one, once you have two or more) fetching crates, so your pad still fills while the rest walk with you.
- **Nobody stands around.** A unit with nothing to shoot and no crate to fetch walks beside a squadmate who is out carrying crates on your side of the field, or walks a slow beat around the base. Tanks always look for a crate carrier to guard first. When raiders reach the base, guards drop that and hold the base. With everyone busy and carriers fighting back, AI duels last about 7 minutes on average (6.8) and the team that fell behind still comes back about 1 in 8 times (144 duels).
- **Carrying a crate** makes anyone, you included, 20% slower, so a carrier is easier to catch.
- Shots are fast but not instant. AI gunners aim only part of the way ahead of a moving target (more on Hard, less on Easy), so a unit that keeps moving or steps aside when it sees a shot coming takes far fewer hits than one standing still.
- Units near their own base heal once they haven't been hit for 3 seconds. A green plus beside the health bar shows it.

## Weapons and counters

Every shot is a real projectile that flies, can miss and is stopped by rocks, mountains and hill crests. Grenades and tank shells fly in an arc and can drop over cover.

| Weapon | Good against | Weak against |
| --- | --- | --- |
| Blaster (trooper) | troopers | heavies, tanks, buildings |
| Grenades (grenadier) | buildings, groups | |
| Minigun (heavy) | troopers: tight aim, so nearly every bullet hits a target that stands still (each bullet is light) | tanks, buildings, targets that dodge |
| Rocket Launcher | heavies, tanks, buildings | troopers |
| Tank cannon | heavies, tanks, buildings | troopers |
| Long Rifle | troopers at long range | buildings |
| Scattergun | anything up close | buildings |
| Sword | groups up close: hits everyone in an arc in front | anything that keeps its distance |
| Slam Hammer | crowds and heavies: winds up, then hits everyone around you and throws them back | ranged units, fast targets |
| Healing Acid (medic) | hurt friends; stings troopers | armor, buildings |
| Knife (every trooper, grenadier, heavy and medic) | one enemy within a step or two in front of you | anything farther, buildings |

**Melee.** Every trooper, grenadier, heavy and medic carries a knife: press **F** to stab. It turns to the nearest enemy in front of you and, if that enemy is a step away, lunges to reach it, so you don't need to aim exactly. It hits hard, hits one target only, and never an ally. The AI stabs any enemy that gets right next to it. The **Sword** and **Slam Hammer** come from armory crates and replace your gun until they break (30 swings for the sword, 14 for the hammer): left click to swing toward the mouse. The sword cuts through everyone in a wide arc in front of you with no wind-up. The hammer takes a short wind-up (a red circle shows where it lands, and you slow down), then hits everyone around you and knocks them back. Melee doesn't get the high-ground bonus, and gunners will try to back away from you. In Boss Raid the sword and hammer hit allies too, so the AI holds a swing and steps around when an ally is in it.

## Special crates

- **Repair kit** (white with a green cross): drop it on your own pad to repair your base and heal nearby units. On an enemy pad it is just a crate. In Boss Raid no repair kits fall until the boss arrives: only plain and armory crates.
- **Armory crate** (steel with yellow stripes): picking it up hands that unit a Long Rifle, a Scattergun, a Sword or a Slam Hammer, with limited ammo or swings.

## Terrain

- **Hills** are walkable high ground. Shooting from higher up gives more range and harder hits, and a hill crest blocks low shots from below. Climbing is slower.
- **Mountains** are walls: nothing walks or shoots through them, so they funnel the fighting between the bases.
- **Rocks** are low cover. A unit on a hill can shoot over them.

## The AI teams

The rivals size up the battlefield every few moments and decide what to do:

- **Gather, defend or attack:** they compare their army with each enemy's defence and attack once they outgun the target, picking whoever is weakest, most damaged or closest. A wave gathers at a rally point before it pushes in. With three or four teams, a base that another rival is already attacking looks less tempting, so the rivals don't all pile onto one team; they gang up only on a runaway leader. Nothing in the AI picks you out as the player: in simulated 1 vs 2 matches the two rivals sent about 85% of their attacks at each other, whether your squad stayed home or followed you out.
- **Stealing:** stand on an enemy pad and press **E** to lift its top crate (the tip line says so). A spinning marker in the robbed team's colour hangs over anyone carrying a stolen crate, the feed says who robbed whom, and the robbed team sends its two closest free units to run the thief down while it is still on their half of the field. Delivered to your pad, it is a crate like any other. The AI steals too, some plans (Hoarder, Rusher) more than others. Not in Boss Raid, where everyone is allied.
- **Carriers fight back:** an AI unit carrying a crate that is hit 3 times in 4 seconds, or loses a quarter of its health, drops the crate, fights back and then goes back for it. Within a few steps of its own pad it finishes the delivery instead. Your own unit never drops a crate by itself.
- **Call off:** a wave falls back when it is losing the fight, when too few of it are left, or when its own base is under attack.
- **Defend:** raiders near the base pull the nearest fighters home, sized to the threat.
- **Counter-build:** they build rockets and tanks against armour, heavies against swarms of troopers, and turrets when their base keeps getting raided.
- **Fight smart:** focus fire on one target, finish off the wounded, go for targets their gun counters, dodge incoming grenades and shells, climb hills for high ground, kite enemies that can't shoot as far, and take cover when hurt.
- **Aggressive:** waves go out early and often, a wave only calls itself off when it is clearly losing, every unit (your squad too) goes after enemies it spots well beyond its gun's reach, and hurt units keep fighting longer before going home. All of this is one set of numbers, `CC.AGGRO` in `js/core/data.js`.
- **Retreat:** badly hurt units go home to heal and come back. Foot soldiers walk around the base while they heal, tanks park behind it, and everyone keeps behind it while raiders are near. An attack goes on without them. Gatherers grab repair kits when their base is damaged and armory crates when they want a better gun.
- **Plans:** each AI team plays one plan, picked at random each match unless you chose one:
  - **Balanced:** a bit of everything.
  - **Rusher:** attacks early and often with cheap troopers and steals more.
  - **Turtle:** digs in behind turrets, then hits hard with a big wave.
  - **Hoarder:** steals crates from other pads and saves up for big builds.
  - **Armored:** saves up for tanks and rocket launchers.
  - **Flanker:** gathers its wave off to the side and hits the base from an angle.
- **Mood:** during the match a team presses its lead when it is well ahead, digs in when its base is badly hurt, and rebuilds when its army is much smaller than its rivals'. After two failed attacks in a row it drops its plan and tries another.
- **Ganging up:** when one team's army is far bigger than everyone else's, the others prefer it as their target.
- **Every match differs:** the plans, a little boldness or caution of each team's own, the crate drops and the map all come from a fresh seed, so the same setup ends differently from round to round. A test plays many watched matches and checks that different teams win and that no plan wins nearly every time.

## Tests

The game rules, terrain, the four maps, the AI's choices and plans, watched matches, the team setup, the boss and friendly fire in Boss Raid, and headless runs of the browser code (playing, resets, watching and raids) are covered by tests that run in Node 18 or later:

```
node --test
```

## Code layout

- `js/core` holds the game rules with no browser code: data tables, team setup, terrain, pathfinding, the world simulation, disasters (`disaster.js`), the AI and the Boss Raid boss (`boss.js`).
- `js/render` draws the scene with Three.js.
- `js/core/maps.js` holds the four environments.
- `js/ui` handles input, the HUD, the setup screen, the watch-mode camera, the shortcut bar and tips (`tips.js`, no DOM so tests run it), sound and the background music (`music.js`).
- `js/main.js` ties it together with a fixed 60 Hz update loop.

Three.js is MIT licensed; its license is in `js/vendor/three.LICENSE`.
