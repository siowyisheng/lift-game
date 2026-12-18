# Day Clock and Game Seconds are decoupled

A Scenario covers a 06:00–22:00 day in about 8 real minutes at 1×, which is ~120× faster than reality (one Game Second per Day Clock minute); if lift physics ran on the same clock, acceleration would be invisible and Lifts would appear to teleport. So the displayed Day Clock advances at a fixed rate per Game Second (`GAME_SECONDS_PER_CLOCK_MINUTE`), while Lifts and Passengers move at watchable speeds in Game Seconds, and 1× plays at `GAME_SECONDS_PER_REAL_SECOND` (2). Patience, Wait Time and all scores are measured in Game Seconds so they stay comparable across Scenarios. This mirrors how Sim Tower handled time.

## Considered Options

- **One clock, only simulate the busy windows**: keeps physics honest but makes the day feel disjointed and complicates traffic generation.
- **One clock at real time**: a day would take hours.
