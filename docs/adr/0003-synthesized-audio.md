# All audio is synthesized at runtime

There are no audio files: the bossa-nova soundtrack and every sound effect are synthesized with the Web Audio API (`src/audio/`). We chose this over sourced CC0/CC-BY assets so that the music can react live to the game (Day Clock sections, a Tension layer, Rush Hour flourishes, a muffled mix while paused), so that each Lift Model gets its own pitched chime, and so that there are no licences or attributions to manage. The trade-off is a soft "synth" timbre rather than recorded instruments.

## Consequences

- The tune is data: `composer.ts` is pure and unit-tested; `engine.ts` schedules it bar by bar with a lookahead timer.
- `AudioDirector` only reads simulation state, so audio can never affect determinism (ADR 0002).
- Browsers block audio until a user gesture, so the AudioContext is created on the first click or key press.
