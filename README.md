# Going Up!

A cosy, anime-flavoured circulation puzzle game, seen side-on in toon-shaded 3D. Build Lifts, Stairs, Escalators and Ramps so that office workers, residents, hotel guests, cinema crowds and metro commuters reach their Tenants with as little Frustration as possible, including the **Wheelbound** people in wheelchairs or pushing strollers and trolleys, who can only use Lifts and Ramps.

Your guide is **Hako-chan**, an earnest lift attendant who takes every Wait Time personally.

## Play

```bash
npm install
npm run dev
```

The game is made for desktop (mouse and keyboard).

- Pick a tool in the bottom toolbar, then **click and drag up or down** the Building to build. A Lift's Shaft follows the drag; Stairs, Escalators and Ramps stack one per Floor. Drag up for an up Escalator, down for a down one.
- Click a Lift to open its card: choose a **Strategy**, mark it **Wheelbound only**, or sell it. **Click or drag along the lamps** beside its Shaft to paint which Floors it stops at, and drag the cones above and below it to resize it.
- Click an Escalator to flip its direction (or press `F`, or double-click it). Click a Tenant to see its Traffic Demand now and its forecast for the day.
- `Space` pauses, `1`–`4` set the speed, `Ctrl+Z` undoes a build (with a full refund) before the day starts, `Delete` sells, `Esc` deselects. Scroll to zoom; drag empty space, right-drag or use WASD/arrows to pan.

**Frustration** comes from waiting beyond Patience (45 Game Seconds per Journey) and from **Effort**: each Floor on Stairs or a Ramp is 2 Effort and each Floor on an Escalator is 1. The first 2 Effort of a Journey are free, after which it climbs steeply. A Wheelbound person with no usable Route is **Stranded** and counts as maximum Frustration.

**Stars** depend only on average Frustration. Each Scenario has a generous **Budget Cap**: you can build past it to experiment, but an over-budget layout can't pass. Your cheapest layout for each Star level and your quickest ★★★ layout are saved, and you can load them again.

There are 6 Tutorials and 20 Buildings, unlocked one after another.

Sound: a bossa-nova "elevator music" soundtrack follows the time of day and gets tense when people do. Lifts chime, Escalators hum and Stairs patter. It's all synthesized in code (see `docs/adr/0003-synthesized-audio.md`).

## Project layout

- `src/sim/`: deterministic, headless simulation (no DOM or rendering). See `docs/adr/0002-deterministic-headless-sim.md`.
- `src/render/`: Three.js renderer with a locked side-on camera (ADR 0004); all models are built in code.
- `src/audio/`: synthesized music and sound effects (composer, Web Audio engine, director).
- `src/ui/`: HUD, toolbar, cards, demand badges, screens and saved personal bests (localStorage).
- `CONTEXT.md`: the domain glossary. Use its terms.
- `docs/adr/`: architecture decisions (two clocks, deterministic sim, synthesized audio, Three.js side view, instant horizontal movement).

```bash
npm test          # simulation tests (Effort rules, Wheelbound routing, Throughput, budget, scenarios)
npm run balance   # play automatic layouts in each Scenario and print the cheapest per Star
npm run build     # type-check and build to dist/
```

Pushing to `main` deploys to GitHub Pages via `.github/workflows/pages.yml`.
