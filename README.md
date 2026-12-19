# Going Up!

A cosy, anime-flavoured lift-logic puzzle game seen side-on, in the spirit of Sim Tower. Build Shafts, pick Lift Models, and tune the Strategies your Lifts follow so the office workers, residents, hotel guests and ramen fans reach their Floors before their Patience runs out.

Your guide is **Hako-chan**, an earnest lift attendant who takes every Wait Time personally.

## Play

```bash
npm install
npm run dev
```

- Click an empty **Shaft Slot** to build a Lift (Standard, Express or Freight). Shafts can span part of the building and stack in one slot.
- Click a Lift to set its **Strategy** and **Service Zone** (which Floors it stops at), or to sell it.
- **📋 Strategies** opens the Strategy library: Sweep Mode, Home Floor, Full Threshold, Door Dwell.
- Scenario 5 unlocks the **🛰 Dispatcher**, which hands each Call to exactly one Lift.
- `Space` pauses, `1`–`4` set speed (1×/2×/4×/8×), and you can scroll or drag to look around (ctrl+scroll zooms).

Sound: a bossa-nova "elevator music" soundtrack follows the time of day and gets tense when Passengers do, and each Lift Model has its own arrival chime. It's all synthesized in code (see `docs/adr/0003-synthesized-audio.md`); use the 🔊 button for volume and mute.

Stars come from the average **Wait Time** and the share of **Stair Walkers**. After a day ends you can replay it with the same layout to iterate on your logic.

## Project layout

- `src/sim/`: deterministic, headless simulation (no DOM or rendering). See `docs/adr/0002-deterministic-headless-sim.md`.
- `src/render/`: PixiJS side-on renderer (all art is drawn in code).
- `src/audio/`: synthesized music and sound effects (composer, Web Audio engine, director).
- `src/ui/`: HUD, panels, screens, saved progress (localStorage).
- `CONTEXT.md`: the domain glossary. Use its terms.
- `docs/adr/`: architecture decisions (two clocks, deterministic sim, synthesized audio).

```bash
npm test          # simulation tests, including "every Scenario can earn 3 stars"
npm run balance   # print scores for reference layouts in each Scenario
npm run build     # type-check and build to dist/
```

Pushing to `main` deploys to GitHub Pages via `.github/workflows/pages.yml`.
