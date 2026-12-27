# ROBO WARS Stage 3D Fighter Assets

Drop your rigged Blender `.glb` exports into the folders below — `/arena` detects and renders them automatically with real-time shadows, dual-accent rim lighting, and selective emissive bloom.

## Primary 3D Fighter Model Convention
For each fighter ID below, place:
- `public/fighters/[id]/model.glb`

### Recommended Export Settings (Blender → glTF 2.0 `.glb`)
- **Format:** Binary glTF (`.glb`)
- **Forward / Up:** `+Y Up`, facing `+Z` (the stage automatically rotates P1 to face right and P2 to face left around the Y-axis — no mirroring!)
- **Auto-Grounding & Scaling:** `FighterStage3D` automatically normalizes each model's height (`2.6`–`3.0` world units) and aligns the bounding-box bottom (`min.y`) flush with the bridge deck (`y = 0`).
- **Emissives for Bloom:** Keep visor, energy core, and weapon emissive strengths `> 1.1` so `<Bloom />` catches only emissives while armor stays razor sharp.

### Embedded Animation Clip Mapping
Clip matching is case-insensitive with fuzzy fallbacks:
| State | Preferred Clip Name | Fuzzy Fallback Match | Loop Mode |
| --- | --- | --- | --- |
| `SELECT` / `INTRO` / `FIGHT` | `Idle` | `/idle\|basic\|loop\|stand\|breath\|combat/i` | Loop (`fadeIn` / `fadeOut`) |
| `FINISHER` (Winner) | `Finisher` | `/finisher\|special\|ult\|super\|attack\|strike\|combo/i` | Play Once (`clampWhenFinished`) |
| `VICTORY` (Loser, optional) | `Defeat` | `/defeat\|ko\|knock\|hit\|death\|fall\|down/i` | Play Once *(or procedural knockback + desaturation)* |

## Fighter IDs & Impact Frame Timings
1. `public/fighters/arc_vanguard/model.glb` — Height `2.75`, Impact frame: `2200ms`
2. `public/fighters/furnace_brute/model.glb` — Height `3.00`, Impact frame: `2400ms`
3. `public/fighters/arachnid_assassin/model.glb` — Height `2.60`, Impact frame: `1950ms`
4. `public/fighters/valkyrie_whip/model.glb` — Height `2.60`, Impact frame: `2100ms`
5. `public/fighters/void_striker/model.glb` — Height `2.75`, Impact frame: `2250ms`
6. `public/fighters/hazard_juggernaut/model.glb` — Height `3.00`, Impact frame: `2500ms`

## Optional Alpha WebM Fallback
If `model.glb` is absent, `/arena` checks for:
- `public/fighters/[id]/basic.webm`
- `public/fighters/[id]/finisher.webm`

If neither file is present yet, `/arena` renders a minimal glowing floor anchor ring with a floating fighter nameplate (no boxy cards or stick-figure SVGs).
