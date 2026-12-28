# RoboWars Blender 5.3.1 Session Handoff

Complete technical summary of the Blender rigging, PBR shading, animation, VFX, and preview-render session for all **13 RoboWars fighters** (`RW-01` – `RW-13`), cross-referenced directly with the `Screening` web/UE5 stage repo (`src/data/roster.ts`, `src/components/FighterStage3D.tsx`, and `src/lib/ueRemoteBridge.ts`).

---

## 1. Session Overview & Environment

| Setting | Value |
| :--- | :--- |
| **Blender Version** | **Blender 5.3.1** (macOS, EEVEE Next) |
| **Blender 5.3 API Notes** | Layered Action API (`action.layers -> strip.channelbags -> cb.fcurves`, `action_slot = act.slots[0]`), `scene.compositing_node_group`, `media_type = 'VIDEO'` before `file_format = 'FFMPEG'` |
| **Frame Rate** | **24 FPS** across all actions and MP4 preview renders |
| **Master `.blend` Output Root** | `/Users/rustspielberg/Documents/Codex/2026-12-24/check-my-current-blender-scene-list/outputs/` |
| **MP4 Preview Renders Dir** | `/Users/rustspielberg/Documents/Codex/2026-12-24/check-my-current-blender-scene-list/outputs/renders/` (1920×1080, 24 FPS, H.264) |
| **Target `Screening` Repo** | `/Users/rustspielberg/cinematic web/Screening` (`robowars-stage-system`, git branch `main`) |
| **Frontend / Engine Stack** | React 19, Vite 6, Three.js 0.187, `@react-three/fiber`, `@react-three/drei`, GSAP, UE 5.9 Remote Control bridge (`RoboWarsPreset`) |
| **Scene Layout Conventions** | **Wave 1 (6 fighters):** built in standalone `.blend` scenes. **Wave 2 (7 fighters):** built cumulatively inside one unified lineup scene facing `-Y`, feet flush at `Z = 0` (`0` frames below `0`), spaced along `X` (`-4.2` to `+4.2`), with all VFX isolated in per-character `VFX_*` collections for clean Unreal Engine FBX / glTF export. Saved progressively through `TwinInferno_Master.blend`. |

---

## 2. Master Summary Table — All 13 Fighters (`RW-01` – `RW-13`)

> **Timestamp note (24 FPS):** Frame values list `(F-1)/24*1000` – `F/24*1000` ms (0-indexed start through end of 1-indexed Blender frame `F`). Compare directly against `src/data/roster.ts` `impactFrameTime` / `basicDurationMs`.

| Code | `FighterId` (`roster.ts`) | Wave | Display Name | Blender Mesh & Armature (Bones) | Exact Blender Action / Clip Names (Frames @ 24 FPS) | Key Impact / Hitstop Frames (ms @ 24 FPS) vs `roster.ts` | Master `.blend` File(s) |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| `RW-01` | `arc_vanguard` | 1 | Arc Vanguard | `Vanguard_Character` (39,950v) + rigid `Vanguard_Sword` (41,317v)<br>`Vanguard_Rig` (**26**, `.L/.R`) | `Vanguard_Draw_And_Breathe` (**72f**, canonical v2)<br>`Vanguard_Blade_Guard` (**40f**, v1 superseded)<br>`Vanguard_Rage_Slash_Finisher` (**100f**) | Finisher slash + 3f `CONSTANT` hitstop: **F57–59** (F57: **2333–2375 ms** vs `roster.ts` `2200 ms`) | `Vanguard_Basic_Master_v2.blend`<br>`Vanguard_Finisher_Master.blend` |
| `RW-02` | `furnace_brute` | 1 | Furnace Brute | `Furnace_Character` (39,934v)<br>`Furnace_Rig` (**26**, 18 anim) | `Magma_Shots` (**40f** loop, F41=F1)<br>`Magma_Blast` (**100f**) | Basic shots: R **F5** (`208 ms`), L **F25** (`1042 ms`)<br>Finisher eruption: **F45–47** (F45: **1833–1875 ms** vs `roster.ts` `2400 ms`; stomp F62) | `Furnace_Basic_Master.blend`<br>`Furnace_Finisher_Master.blend` |
| `RW-03` | `arachnid_assassin` | 1 | Arachnid Assassin | `Arachnid_Character` (39,907v, Y+0.40)<br>`Arachnid_Rig` (**28**, 20 anim, incl. `Claws_L/R`) | `Predator_Prowl` (**40f** loop, F41=F1)<br>`Twin_Cross_X_Slash` (**100f**) | Basic head twitch: **F14–19**<br>Finisher X-slash + 3f `CONSTANT` hitstop: **F35–37** (F35: **1417–1458 ms** vs `roster.ts` `1950 ms`; rip-through F38) | `Arachnid_Basic_Master.blend`<br>`Arachnid_Finisher_Master.blend` |
| `RW-04` | `valkyrie_whip` | 1 | Valkyrie Whip | `Valkyrie_Character` (39,930v)<br>`Valkyrie_Whip_Rig` (**32**: 26 `.L/.R` + 6-bone whip `Whip_Bone_01..06`) | `Whip_Crack_Prowl` (**40f** loop, F41=F1)<br>`Valkyrie_Whip_Splash_Finisher` (**100f**) | Basic whip snap: **F18–22** (peak F18: `750 ms`)<br>Finisher floor slam + 3f `CONSTANT` hold: **F61–63** (F61: **2500–2542 ms** vs `roster.ts` `2100 ms`) | `Valkyrie_Whip_Basic_Short.blend`<br>`Valkyrie_Whip_Finisher_Master.blend` |
| `RW-05` | `void_striker` | 1 | Void Striker | `Void_Character` (39,407v) + `Void_Back_Receptors`<br>`Void_Rig` (**30**: 26 biped + 4 pods `Pod_UL/UR/LL/LR`) | `Void_Singularity_Hold` (**40f** loop, active idle)<br>`Void_Pulse_Shots` (**40f** loop, stashed base)<br>`Void_Plasma_Barrage` (**100f**) | Basic darts: R **F6** (`250 ms`), L **F26** (`1083 ms`)<br>Finisher 4-pod + dual beam: **F43–62** (F43: **1750–1792 ms** vs `roster.ts` `2250 ms`) | `Void_Basic_Master.blend`<br>`Void_Finisher_Master.blend` |
| `RW-06` | `hazard_juggernaut` | 1 | Hazard / Toxic Juggernaut | `Juggernaut_Character` (39,892v) + rigid gun (`tripo_node_4c2847aa...`)<br>`Juggernaut_Rig` (**31**: 21 deform + 10 IK/ctrl incl. `Weapon`) | `Heavy_Armed_Walk_Cycle` (**40f** loop, F41=F1)<br>`Ultimate_Toxic_Finisher` (**100f**) | Walk stomps: **F5 & F25** (weapon/head lag **F8 & F28**)<br>Finisher acid beam: **F46–48** (F46: **1875–1917 ms** vs `roster.ts` `2500 ms`; recoil F49–58) | `Juggernaut_Walk_Shooting_VFX.blend`<br>`Juggernaut_Finisher_VFX_Master.blend`<br>(backups: `Juggernaut_Walk_Backup.blend`, `Juggernaut_Finisher_Master.blend`) |
| `RW-07` | `crimson_sovereign` | 2 | Crimson Sovereign (`X = -4.2`) | `Armored_Warrior` (39,739v welded)<br>`root_crimson` (**34**: 22 biped + 12-bone 3-strand cape) | `crimson_stance` (**72f** loop)<br>`crimson_base` (**42f**, `1750 ms` vs `roster.ts` `1750 ms`)<br>`crimson_finisher` (**105f**) | Base: kick **F16** (`667 ms`), backfist **F27** (`1125 ms`)<br>Finisher meteor crash: **F75** (**3083–3125 ms** vs `roster.ts` `2420 ms`; wings F22, halo F55) | `CrimsonSovereign_Master.blend`<br>(and `TwinInferno_Master.blend`) |
| `RW-08` | `frost_colossus` | 2 | Frost Colossus (`X = -2.8`) | `Mecha_Robot` (39,967v welded)<br>`root_frost` (**22**) | `frost_stance` (**80f** loop)<br>`frost_base` (**46f**, `1917 ms` vs `roster.ts` `1875 ms`)<br>`frost_finisher` (**110f**) | Base ram peak: **F23** (`958 ms`)<br>Finisher stomp/monolith: **F66** (**2708–2750 ms**), shatter **F88** (**3625–3667 ms** vs `roster.ts` `2580 ms`; chest slam F22) | `FrostColossus_Master.blend`<br>(and `TwinInferno_Master.blend`) |
| `RW-09` | `amethyst_wraith` | 2 | Amethyst Wraith (`X = -1.4`) | `Purple_Cape` (39,960v welded)<br>`root_wraith` (**34**: 22 biped + 12-bone 3-strand silk cloak) | `wraith_stance` (**84f** loop, hover)<br>`wraith_base` (**38f**, `1583 ms` vs `roster.ts` `1580 ms`)<br>`wraith_finisher` (**115f**) | Base shard flick: **F17** (`708 ms`)<br>Finisher gravity implosion: **F79–83** (peak **F80**: **3292–3333 ms** vs `roster.ts` `2660 ms`; halo F25, obelisks F48, clench F74) | `AmethystWraith_Master.blend`<br>(and `TwinInferno_Master.blend`) |
| `RW-10` | `cyber_oni` | 2 | Cyber Oni (`X = 0.0`) | `RedBlue_Robo` (9,525v welded)<br>`root_oni` (**22**) | `oni_stance` (**64f** loop)<br>`oni_base` (**36f**, `1500 ms` vs `roster.ts` `1500 ms`)<br>`oni_finisher` (**102f**) | Base palm hitstop: **F11–15** (peak **F13**: `542 ms`)<br>Finisher anchor stomp **F60** (`2458–2500 ms`), Dragon Uppercut apex **F75** (**3083–3125 ms** vs `roster.ts` `2330 ms`; blitz F20–55) | `CyberOni_Master.blend`<br>(and `TwinInferno_Master.blend`) |
| `RW-11` | `chrome_kinetic` | 2 | Chrome Kinetic (`X = +1.4`) | `Robotoid_Warrior` (9,466v welded)<br>`root_kinetic` (**22**) | `kinetic_stance` (**56f** loop)<br>`kinetic_base` (**38f**, `1583 ms` vs `roster.ts` `1580 ms`)<br>`kinetic_finisher` (**108f**) | Base left hook hitstop: **F16–19** (peak **F17**: `708 ms`, slip F10)<br>Finisher Mach-cone punch: **F63** (**2583–2625 ms** vs `roster.ts` `2500 ms`; coil F42, recoil F76) | `ChromeKinetic_Master.blend`<br>(and `TwinInferno_Master.blend`) |
| `RW-12` | `solar_centurion` | 2 | Solar Centurion (`X = +2.8`) | `Yellow_Robo` (9,512v welded)<br>`root_solar` (**22**) | `solar_stance` (**72f** loop)<br>`solar_base` (**42f**, `1750 ms` vs `roster.ts` `1750 ms`)<br>`solar_finisher` (**116f**) | Base: buckler bash **F11** (`458 ms`), spear jab **F23** (`958 ms`)<br>Finisher javelin starburst: **F80–82** (**3292–3417 ms** vs `roster.ts` `2750 ms`; portal/lances F38, wind-up F62) | `SolarCenturion_Master.blend`<br>(and `TwinInferno_Master.blend`) |
| `RW-13` | `twin_inferno` | 2 | Twin Inferno (`X = +4.2`) | `TwoHeaded_Robot` (10,040v welded)<br>`root` (**24**: 20 body + **dual `Neck_L`/`Head_L` & `Neck_R`/`Head_R`**) | `inferno_stance` (**88f** loop)<br>`inferno_base` (**46f**, `1917 ms` vs `roster.ts` `1875 ms`)<br>`inferno_finisher` (**116f**) | Base double-fist chop hitstop: **F25–27** (peak **F25**: `1042 ms`)<br>Finisher twin lava beams F56–83, geyser peak **F68** (**2792–2833 ms** vs `roster.ts` `2830 ms`; roar F18–26, crater F34–39) | `TwinInferno_Master.blend` |

---

## 3. Detailed Per-Fighter Rig, Bone, Weighting, Shader & VFX Notes

### Wave 1 — Standalone 6 Fighters

1. **Arc Vanguard (`RW-01` / `arc_vanguard`)**
   - **Rig & Rigid Sword:** `Vanguard_Rig` (26 bones, `.L/.R` naming). `Vanguard_Sword` (41,317 verts, aligned along `-Y` to `-0.644 m`, scaled `0.80`) is **direct bone-parented** (`parent_type = 'BONE'`, `parent_bone = 'Hand.R'`, zero automatic weights). `Sword_Tip_Origin` Empty placed at `(0, -0.644, 0)`.
   - **Look-Dev / Materials:** Preserved 4K `robotic_warrior_3d_model_basecolor/_normal` + sword `79e8fd7c-b1c4-4aa4-92a5-da4f5d15bd15_basecolor.jpg/_normal.png`. Fixed cyan washout in v2 with a pixel-accurate 4K UV cyan mask on `Mat_Vanguard_Armor` (`Emission 4.2`), `Mat_Vanguard_Endo`, `Mat_Vanguard_Arc_Emissive` (`6.0–8.5`), Compositor Glare `Threshold = 3.2, Strength = 0.25`, `VFX_Blade_Light = 55 W`.
   - **Animation & VFX:** `Vanguard_Draw_And_Breathe` (v2 canonical, 72f: smooth draw F1–28, breathing F29–72; stashed in `Basic_Draw_Breathe_Stash`). `Vanguard_Blade_Guard` (v1, 40f, superseded). `Vanguard_Rage_Slash_Finisher` (100f: coil F1–14, wide-arm rage breakout F15–34, 2.75 m jump/wind-up F35–52, slash + 3f `CONSTANT` hitstop F57–59, recovery F60–100). Collections: `VFX_Vanguard_Basic` (5 objects), `VFX_Vanguard_Finisher` (11 objects incl. rage shell, arcs, slash ribbon, shockwave, `Cam_Vanguard_Finisher`).

2. **Furnace Brute (`RW-02` / `furnace_brute`)**
   - **Rig & Rigid Core:** `Furnace_Rig` (26 bones, 18 animated; IK knee pole angles **`-98.28°` L / `-81.72°` R**). **938 chest reactor vertices** locked `1.0` rigidly to `Chest`.
   - **Materials:** 4K `furnace_basecolor/_normal` upgraded with `Mat_Furnace_Armor`, `Mat_Seared_Gauntlets`, `Mat_Furnace_Core_Emissive`.
   - **Animation & VFX:** `Magma_Shots` (40f loop, `CYCLES`, 468 keys; stashed in `Basic_Magma_Shots_Stash`). `Magma_Blast` (100f, 738 keys: brace F1–20, convergence F21–44, fire F45–47, skid recoil F48–60, stomp F62, recovery F61–100). Collections: `VFX_Furnace_Basic` (12 objects), `VFX_Furnace_Finisher` (14 objects incl. `Magma_Muzzle_Origin`, 0.55 m charge orb, 2 intake rings, beam core/jacket, 18,000 W light, 140° `Cam_Furnace_Orbit`).

3. **Arachnid Assassin (`RW-03` / `arachnid_assassin`)**
   - **Rig & Rigid Blades:** Mesh Y-shifted `+0.40` to center body from dorsal stinger. `Arachnid_Rig` (28 bones, 20 animated incl. `Claws_L/R`, `Foot_IK_L/R`, `Knee_Pole_L/R`; IK pole angles **`-96.85°` L / `-83.15°` R**). **1,273 L + 1,343 R forearm blade vertices** locked `1.0` rigidly to `Forearm_L/R`.
   - **Materials:** 4K `robot_character_3d_model_basecolor/_normal` + `Mat_Arachnid_Carapace`, `Mat_Arachnid_Endoskeleton`, `Mat_Arachnid_Magenta_Core`.
   - **Animation & VFX:** `Predator_Prowl` (40f loop, 348 arm + 5 emis keys, head twitch F14–19; stashed in `Prowl_Stash`). `Twin_Cross_X_Slash` (100f, 1,026 keys: coil F1–20, 4.5 m blitz dash F21–32, slash + 3f `CONSTANT` hitstop F35–37, rip-through F38, skid F39–55, neck twitch F72, blade flick F82–88; stashed in `Finisher_Stash`). Collection: `VFX_Arachnid` (bug-aura swarms, eye trails, `VFX_XSlash_Diag_1/2`, 3,800 W light, 140° `Cam_Finisher_Orbit`).

4. **Valkyrie Whip (`RW-04` / `valkyrie_whip`)**
   - **Rig, Rigid Handle & Whip Chain:** Centered by `(-0.025, -0.130, 0.0)`. `Valkyrie_Whip_Rig` (32 bones: 26 biped `.L/.R` + linear 6-bone whip chain `Whip_Bone_01` → `Whip_Bone_06` parented to `Hand.R` at `Whip_Nozzle_Origin`). Whip shortened 50% from `3.0 m` → **`1.50 m`** (`0.25 m × 6`). **5,035 right-hand emitter handle vertices** locked `1.0` rigidly to `Hand.R`.
   - **Materials:** 4K `fml_war_basecolor/_normal` preserved (crimson emissive boost `#EF4444`) + `Mat_Pink_Lightning_Whip`.
   - **Animation & VFX:** `Whip_Crack_Prowl` (40f loop, 702 keys, 24 bones, 2f overlapping delay down whip chain; re-animated for 1.50 m whip staying above `Z > 0.15 m`; stashed in `Basic_Whip_Prowl_Stash`). `Valkyrie_Whip_Splash_Finisher` (100f, 1,428 keys: coil F1–16, 2.9 m jump F17–32, mid-air 4.5-turn spin F33–56, dive F57–60, floor slam + 3f `CONSTANT` hold F61–63, recovery F64–100; stashed in `Finisher_Splash_Stash`). Collections: `VFX_Pink_Whip` (8 objects: core lash + forked tip, 2 secondary crackling arcs, nozzle/tip lights), `VFX_Whip_Finisher` (8 objects: 3 spin blur rings, shockwave, 16-arc splash crown, 12,000 W light, `Cam_Valkyrie_Finisher`).

5. **Void Striker (`RW-05` / `void_striker`)**
   - **Rig & Deployable Back Pods:** `Void_Rig` (30 bones: 26 biped + **4 articulated dorsal pod bones `Pod_UL`, `Pod_UR`, `Pod_LL`, `Pod_LR`** parented to `Chest`). Rigidly bone-parented `Void_Back_Receptors` (`Pod_*_Housing` + `Pod_*_Emitter`).
   - **Materials:** 4K normal preserved + `Mat_Void_Armor`, `Mat_Void_Endo`, `Mat_Void_Plasma_Emissive`.
   - **Animation & VFX:** `Void_Pulse_Shots` (40f loop, 462 keys, pods retracted; stashed in `Basic_Pulse_Shots_Stash`). `Void_Singularity_Hold` (40f loop, 504 keys, pods folded flush, active idle in `Void_Basic_Master.blend`). `Void_Plasma_Barrage` (100f, 810 keys: pod fan-out F6–18, overcharge F19–42, 4-pod + dual-forearm beam fire F43–62, retract F63–82, reset F83–100; stashed in `Finisher_Barrage_Stash`). Collections: `VFX_Void_Basic` (9 objects: obsidian/violet singularity sphere, 2 counter-rotating gyro rings, 10 orbiting motes), `VFX_Void_Finisher` (29 objects: orbs, rings, cores, sheaths, arcs, shocks × 4 pods, 14,000 W lights, 120° `Cam_Void_Orbit`).

6. **Hazard / Toxic Juggernaut (`RW-06` / `hazard_juggernaut`)**
   - **Rig & Separate Rotary Gun:** `Juggernaut_Character` (`tripo_node_6d4688c7-ca1e-4ec3-8165-165c5433af8a`, 39,892 merged verts). Separate gun (`tripo_node_4c2847aa-a457-4487-bd47-c4b1c6f49d10`, scaled `0.68`) **rigidly bone-parented to `Weapon`** (zero auto-weights). `Juggernaut_Rig` (31 bones: 21 deform + 10 IK/control `Foot_IK_L/R`, `Knee_Pole_L/R`, `Hand_IK_L/R`, `Elbow_Pole_L/R`, `Weapon`; IK knee pole angles **`-95.64°` L / `-84.36°` R**).
   - **Materials:** 4K packed `4e4eb191-e5f5-435a-8967-e6c6ef58f1f5_basecolor/_normal` + `steampunk_gatling_gun_3d_model_basecolor.jpg/_normal.jpg`, upgraded to `Mat_Hazard_Armor`, `Mat_Toxic_Acid_Emissive`, `Mat_Corroded_Gun`.
   - **Animation & VFX:** `Heavy_Armed_Walk_Cycle` (40f loop, `CYCLES`, 594 keys, 17 bones, in-place; stashed in `Walk_Cycle_Stash`). `Ultimate_Toxic_Finisher` (100f, 882 arm + 31 FX keys: charge F1–20, surge F21–45, fire F46–48, recoil F49–58, recovery F59–100). Collection: `VFX_Toxic` (20 objects in finisher incl. `Muzzle_VFX_Origin`, mist shells, eye flame trails, beam core/plasma, 15,000 W muzzle light; 15 objects in walk-shooting incl. 8 staggered tracers + strobe flash).

---

### Wave 2 — Unified 7-Fighter Lineup (`TwinInferno_Master.blend`)

All 7 Wave 2 fighters share standardized lowercase UE-friendly body bones (`root`, `pelvis`, `spine_01`, `spine_02`, `neck`, `head`, `clavicle_*`, `upperarm_*`, `lowerarm_*`, `hand_*`, `thigh_*`, `calf_*`, `foot_*`), face `-Y`, sit flush at `Z = 0` (`0` frames below `0`), and keep VFX strictly separated in `VFX_*` collections.

7. **Crimson Sovereign (`RW-07` / `crimson_sovereign`, `X = -4.2`)**
   - **Welding & Cape Fix:** `51,224 → 39,739` welded verts. **3-strand 12-bone cape chain** (`cape_l_01..04`, `cape_c_01..04`, `cape_r_01..04`). BFS-isolated **5,819 cape verts** and deleted **155 fused calf/hem bridge faces** below `z = 0.63` → `0` stretched edges.
   - **Armature:** `root_crimson` (renamed from `root` when adding #2) — 34 bones.
   - **VFX Collection:** `VFX_CrimsonSovereign` (13 objects across `VFX_CS_Stance/Base/Finisher`: ember wisps, boot flame arc, phoenix wing ribbons, solar ring halo, spiral tornado column, point light).

8. **Frost Colossus (`RW-08` / `frost_colossus`, `X = -2.8`)**
   - **Welding & Rigid Armor Fix:** `47,998 → 39,967` welded verts. Rigid locks on dorsal vent pods, helmet dome, neck collar, and chest reactor. Stiffened pauldrons (**72% clavicle / 28% upperarm**) + 3 smooth passes on transition seams → `0` stretched edges.
   - **Armature / Shader:** `root_frost` (22 bones); emissive driver node `FC_Core_Emis`.
   - **VFX Collection:** `VFX_FrostColossus` (77 objects across `VFX_FC_Stance/Base/Finisher`, including 44 diamond ice monolith shatter fragments, cryo mist puffs, shoulder ram cone).

9. **Amethyst Wraith (`RW-09` / `amethyst_wraith`, `X = -1.4`)**
   - **Welding & Cloak Fix:** Source swapped from `purple_robo.glb` to **`purplecape.glb`**. `49,524 → 39,960` welded verts. **3-strand 12-bone silk cloak chain** (`cape_l/c/r_01..04`). BFS-isolated **11,153 cloak verts** + removed fused bridge faces + **57 stray slivers**. Zero-G levitation hover (`min_z ≈ 0.14–0.42 m`).
   - **Armature / Shader:** `root_wraith` (34 bones); emissive driver node `AW_Core_Emis`.
   - **VFX Collection:** `VFX_AmethystWraith` (19 objects across `VFX_AW_Stance/Base/Finisher`: rune motes, 3 curved amethyst darts, eclipse halo, pitch-black Fresnel singularity + 5 royal-violet obelisk shards).

10. **Cyber Oni (`RW-10` / `cyber_oni`, `X = 0.0`)**
    - **Welding & Helmet Lock:** `12,784 → 9,525` welded verts. **376 horned kabuto helmet vertices** locked rigidly to `head`.
    - **Armature / Shader:** `root_oni` (22 bones); emissive driver node `CO_Core_Emis`.
    - **VFX Collection:** `VFX_CyberOni` (13 objects across `VFX_CO_Stance/Base/Finisher`: steam wisps, sonic palm ring, bio-lightning arcs, ground cracks, scarlet dragon helix).

11. **Chrome Kinetic (`RW-11` / `chrome_kinetic`, `X = +1.4`)**
    - **Welding & Head Lock:** `14,350 → 9,466` welded verts. **395 head vertices** locked rigidly to `head`.
    - **Armature / Shader:** `root_kinetic` (22 bones); emissive driver node `CK_Core_Emis`.
    - **VFX Collection:** `VFX_ChromeKinetic` (39 objects across `VFX_CK_Stance/Base/Finisher`: hook arc trail, kinetic pop ring, orbiting debris shards/coil rings, triple translucent Mach vapor cones shifted forward, ground pressure trench).

12. **Solar Centurion (`RW-12` / `solar_centurion`, `X = +2.8`)**
    - **Welding & Crest Lock:** `15,356 → 9,512` welded verts. **592 Mohawk crest/helmet vertices** locked rigidly to `head`. Hard-light buckler & spear bone-parented cleanly.
    - **Armature / Shader:** `root_solar` (22 bones); emissive driver node `SC_Core_Emis`.
    - **VFX Collection:** `VFX_SolarCenturion` (17 objects across `VFX_SC_Stance/Base/Finisher`: hexagonal buckler, hard-light spear, overhead sunburst portal, 6 descending lances, colossal javelin, floor runes).
    - **Solved Render Bug:** Per-object `hide_viewport` / `hide_render = True` previously masked VFX even when sub-collections were visible; fixed by keeping per-object hide flags `False` and toggling only sub-collections.

13. **Twin Inferno (`RW-13` / `twin_inferno`, `X = +4.2`)**
    - **Welding & Dual-Head Rig:** `15,292 → 10,040` welded verts. **24 bones** with **two completely independent neck/head chains**: `Neck_L`/`Head_L` (`+X`) and `Neck_R`/`Head_R` (`-X`), both parented separately to `spine_02` with `use_connect = False`. Rigid skull locks (`z ≥ 0.895`), cross-side weight zeroing, smooth shoulder/neck ramp → **`0` stretched edges > 2×** on simultaneous `±35°` opposing head-yaw stress test.
    - **Armature / Shader:** `root` (24 bones); shader nodes `TI_Core_Emis` + `TI_LavaMask`.
    - **VFX Collection:** `VFX_TwinInferno` (19 objects across `VFX_TI_Stance/Base/Finisher`: bone-parented crown flames, skull lightning arcs, slag sparks, floor magma fissure & crater, converging twin scissor lava beams, soft-top fading obsidian-lava geyser with flat cap removed).
    - **Solved Render Bug:** `inferno_finisher.mp4` stalled under EEVEE `BLENDED` transparency overdraw; fixed by switching finisher VFX materials to **`DITHERED` transparency at 8 samples**.

---

## 4. File & Asset Path Inventory

### 4.1 Source Input `.glb` Files

| Fighter(s) | Source `.glb` Path |
| :--- | :--- |
| `arc_vanguard` (`RW-01`) | `/Users/rustspielberg/.gemini/antigravity/brain/8f858418-5ae8-4870-ba89-250e3f046fe7/.user_uploaded/media_1798386914646_0a4d5201.glb` (`robotic_warrior_3d_model.glb`)<br>`/Users/rustspielberg/.gemini/antigravity/brain/8f858418-5ae8-4870-ba89-250e3f046fe7/.user_uploaded/media_1798383336583_204463a3.glb` (`Cyansword.glb`) |
| `furnace_brute` (`RW-02`) | `/Users/rustspielberg/.gemini/antigravity/brain/8f858418-5ae8-4870-ba89-250e3f046fe7/.user_uploaded/media_1798366679653_227348da.glb` (`furnace.glb`) |
| `arachnid_assassin` (`RW-03`) | `/Users/rustspielberg/.gemini/antigravity/brain/8f858418-5ae8-4870-ba89-250e3f046fe7/.user_uploaded/media_1798364762433_9b88290b.glb` & `..._ddf2ed1c.glb` (`robot_character_3d_model.glb`) |
| `valkyrie_whip` (`RW-04`) | `/Users/rustspielberg/Downloads/fml_war.glb` |
| `void_striker` (`RW-05`) | `/Users/rustspielberg/Downloads/cybernetic humanoid 3d model.glb` |
| `hazard_juggernaut` (`RW-06`) | Pre-loaded in initial Blender scene (`tripo_node_6d4688c7-ca1e-4ec3-8165-165c5433af8a` + `tripo_node_4c2847aa-a457-4487-bd47-c4b1c6f49d10`) |
| `crimson_sovereign` (`RW-07`) | `/Users/rustspielberg/.gemini/antigravity/brain/8f858418-5ae8-4870-ba89-250e3f046fe7/.user_uploaded/media_1798445239216_9f9e954a.glb` (`armored_warrior_3d_model.glb`) |
| `frost_colossus` (`RW-08`) | `/Users/rustspielberg/.gemini/antigravity/brain/8f858418-5ae8-4870-ba89-250e3f046fe7/.user_uploaded/media_1798445239216_1c8f2a90.glb` (`mecha_robot_3d_model.glb`) |
| `amethyst_wraith` (`RW-09`) | `/Users/rustspielberg/Downloads/purplecape.glb` (**replaced** `media_1798445239217_49fcc94f.glb` / `purple_robo.glb`) |
| `cyber_oni` (`RW-10`) | `/Users/rustspielberg/Downloads/redblue.glb` |
| `chrome_kinetic` (`RW-11`) | `/Users/rustspielberg/Downloads/robotoid warrior 3d model.glb` |
| `solar_centurion` (`RW-12`) | `/Users/rustspielberg/Downloads/yellow robo.glb` |
| `twin_inferno` (`RW-13`) | `/Users/rustspielberg/Downloads/two-headed robot 3d model.glb` |

### 4.2 Master `.blend` Files
Directory: `/Users/rustspielberg/Documents/Codex/2026-12-24/check-my-current-blender-scene-list/outputs/`

- **Wave 1:** `Juggernaut_Walk_Backup.blend` (19.86 MB), `Juggernaut_Finisher_Master.blend` (19.89 MB), `Juggernaut_Finisher_VFX_Master.blend`, `Juggernaut_Walk_Shooting_VFX.blend`, `Arachnid_Basic_Master.blend`, `Arachnid_Finisher_Master.blend`, `Furnace_Basic_Master.blend`, `Furnace_Finisher_Master.blend`, `Valkyrie_Whip_Setup.blend`, `Valkyrie_Whip_Master.blend`, `Valkyrie_Whip_Finisher_Master.blend`, `Valkyrie_Whip_Basic_Short.blend`, `Void_Basic_Master.blend`, `Void_Finisher_Master.blend`, `Vanguard_Basic_Master.blend`, `Vanguard_Basic_Master_v2.blend`, `Vanguard_Finisher_Master.blend`
- **Wave 2 (cumulative snapshots):** `CrimsonSovereign_Master.blend` (50.94 MB), `FrostColossus_Master.blend` (51.82 MB), `AmethystWraith_Master.blend` (53.04 MB), `CyberOni_Master.blend` (55.25 MB), `ChromeKinetic_Master.blend` (55.42 MB), `SolarCenturion_Master.blend` (55.60 MB), **`TwinInferno_Master.blend` (55.86 MB — latest complete 7-fighter lineup)**

### 4.3 Rendered 1080p MP4 Preview Videos
Directory: `/Users/rustspielberg/Documents/Codex/2026-12-24/check-my-current-blender-scene-list/outputs/renders/` (1920×1080 @ 24 FPS, H.264)

| Wave | Fighter | File(s) & Size / Frames |
| :---: | :--- | :--- |
| 1 | `arc_vanguard` | `vanguard_blade_guard.mp4` (0.60 MB, 40f, v1)<br>`vanguard_draw_and_breathe.mp4` (0.96 MB, 72f, v2)<br>`vanguard_rage_slash.mp4` (100f — **⚠️ verify on disk: MCP timed out during render**) |
| 1 | `furnace_brute` | `furnace_magma_shots.mp4` (1.02 MB, 40f)<br>`furnace_magma_blast.mp4` (2.76 MB, 100f) |
| 1 | `arachnid_assassin` | `arachnid_predator_prowl.mp4` (0.81 MB, 40f)<br>`arachnid_finisher_xslash.mp4` (2.63 MB, 100f) |
| 1 | `valkyrie_whip` | `valkyrie_whip_base_short.mp4` (0.60 MB, 40f)<br>`valkyrie_whip_splash.mp4` (100f — **⚠️ verify on disk: MCP timed out during render**) |
| 1 | `void_striker` | `void_pulse_shots.mp4` (0.54 MB, 40f)<br>`void_singularity_hold.mp4` (0.46 MB, 40f)<br>`void_plasma_barrage.mp4` (1.72 MB, 100f) |
| 1 | `hazard_juggernaut` | `juggernaut_walk_shooting.mp4` (0.77 MB, 40f)<br>`juggernaut_finisher_vfx.mp4` (1.98 MB, 100f) |
| 2 | `crimson_sovereign` | `crimson_stance.mp4` (0.30 MB, 72f), `crimson_base.mp4` (0.37 MB, 42f), `crimson_finisher.mp4` (2.28 MB, 105f) |
| 2 | `frost_colossus` | `frost_stance.mp4` (0.54 MB, 80f), `frost_base.mp4` (0.54 MB, 46f), `frost_finisher.mp4` (1.47 MB, 110f) |
| 2 | `amethyst_wraith` | `wraith_stance.mp4` (0.52 MB, 84f), `wraith_base.mp4` (0.28 MB, 38f), `wraith_finisher.mp4` (1.41 MB, 115f) |
| 2 | `cyber_oni` | `oni_stance.mp4` (0.51 MB, 64f), `oni_base.mp4` (0.40 MB, 36f), `oni_finisher.mp4` (1.78 MB, 102f) |
| 2 | `chrome_kinetic` | `kinetic_stance.mp4` (0.36 MB, 56f), `kinetic_base.mp4` (0.31 MB, 38f), `kinetic_finisher.mp4` (0.88 MB, 108f) |
| 2 | `solar_centurion` | `solar_stance.mp4` (0.30 MB, 72f), `solar_base.mp4` (0.29 MB, 42f), `solar_finisher.mp4` (1.03 MB, 116f) |
| 2 | `twin_inferno` | `inferno_stance.mp4` (1.22 MB, 88f), `inferno_base.mp4` (0.42 MB, 46f), `inferno_finisher.mp4` (4.30 MB, 116f) |

### 4.4 Textures Status
- All **4K BaseColor & Normal maps** are **packed inside the master `.blend` files** — they have **not** yet been unpacked into standalone texture folders for Unreal Engine 5.9.
- Documented packed texture names from Wave 1:
  - `hazard_juggernaut`: `4e4eb191-e5f5-435a-8967-e6c6ef58f1f5_basecolor/_normal`, `steampunk_gatling_gun_3d_model_basecolor.jpg/_normal.jpg`
  - `arachnid_assassin`: `robot_character_3d_model_basecolor/_normal`
  - `furnace_brute`: `furnace_basecolor/_normal`
  - `valkyrie_whip`: `fml_war_basecolor/_normal`
  - `arc_vanguard`: `robotic_warrior_3d_model_basecolor/_normal`, `79e8fd7c-b1c4-4aa4-92a5-da4f5d15bd15_basecolor.jpg/_normal.png`
  - `void_striker` + all 7 Wave 2 fighters: embedded 4K BaseColor/Normal textures imported from their respective `.glb` sources and packed in `*.blend`.

### 4.5 Exported `.glb` / `.fbx` Status (Honest Accounting)
- **`Screening` expects** uncompressed animated `.glb` models at `/Users/rustspielberg/cinematic web/Screening/public/fighters/<fighter_id>/model.glb` (loaded as `/fighters/<id>/model.glb?v=4` in `src/data/roster.ts`).
- **No `.fbx` exports (for UE 5.9) and no final Wave 2 animated `.glb` exports were executed from Blender during this session.** All completed rigs, NLA actions, shader setups, and packed 4K textures currently live inside the master `.blend` files listed in §4.2.

---

## 5. `Screening` Web App & UE 5.9 Compatibility Notes

### 5.1 `FighterStage3D.tsx` Clip & Bone Matching
- **Animation clip matching regexes** (`src/components/FighterStage3D.tsx`):
  - `idle`: `/^(basic|idle|stance)$|idle|basic|stance|loop|stand|breath|combat/i` (fallback index `0`)
  - `base`: `/^base$|_base$|attack|strike|combo/i` (fallback: `idleClip`)
  - `finisher`: `/^finisher$|_finisher$|finisher|special|ult|super/i` (fallback index `1` if `names.length > 1`)
  - `defeat`: `/^defeat$|_defeat$|defeat|ko|knock|hit|death|fall|down/i` (no fallback index)
- **Clip-name mismatch warning (Wave 1 vs Wave 2):**
  - **Wave 2 (`*_stance`, `*_base`, `*_finisher`)** matches `idle`, `base`, and `finisher` regexes automatically.
  - **Wave 1** names (`Vanguard_Draw_And_Breathe`, `Magma_Shots`, `Predator_Prowl`, `Whip_Crack_Prowl`, `Void_Singularity_Hold`, `Void_Pulse_Shots`, `Heavy_Armed_Walk_Cycle`, `Twin_Cross_X_Slash`, `Magma_Blast`, `Void_Plasma_Barrage`, etc.) do **not** all match the regexes cleanly (for example, `Predator_Prowl`, `Magma_Shots`, `Heavy_Armed_Walk_Cycle` fall back to index `0`; `Twin_Cross_X_Slash`, `Magma_Blast`, `Void_Plasma_Barrage` rely on fallback index `1`). Rename actions on export (or update `clips` in `src/data/roster.ts`) for deterministic binding.
- **Bone matching regexes** (`src/components/FighterStage3D.tsx`):
  - `chestBone`: `/^(chest|spine_?0?2|spine|upperchest|torso)$/i`
  - `handRBone`: `/^(hand[._]?r|righthand|weapon|whip_bone_01)$/i`
  - Both Wave 1 (`Chest`, `Hand.R`, `Weapon`, `Whip_Bone_01`) and Wave 2 (`spine_02`, `hand_r`) satisfy these regexes.

### 5.2 UE 5.9 Remote Control Bridge (`src/lib/ueRemoteBridge.ts`)
- Calls preset endpoint `/ue-remote/remote/preset/RoboWarsPreset/function/<Name>` with:
  - `SelectFighter` (`Side`, `FighterId`, `TeamName`)
  - `StartIntro` (`P1FighterId`, `P2FighterId`, `TeamAName`, `TeamBName`, `Round`)
  - `PlayMatchAftermath` (`WinnerSide`, `P1FighterId`, `P2FighterId`, `SfxEnabled`)
  - `ResetStage` (`{}`)
  - `ToggleAudio` (`Muted`, `SfxEnabled`, `Volume`)
- All UE 5.9 `FighterId` strings must match `src/data/roster.ts` exactly (`arc_vanguard` … `twin_inferno`).

---

## 6. Remaining Fixes & Pending Steps Checklist

- [ ] **1. Export clean animated `.glb` files for `Screening`** into `public/fighters/<id>/model.glb` for all 13 fighters:
  - Hide all `VFX_*` collections before export.
  - Recenter each Wave 2 fighter from its lineup `X` offset (`-4.2` … `+4.2`) back to `(0, 0, 0)` before individual export.
  - Keep glTFs uncompressed (matching `useGLTF(fighter.modelUrl, false, false)` in `FighterStage3D.tsx`) and either rename Wave 1 clips to `basic`/`base`/`finisher` or update `clips` in `src/data/roster.ts`.
- [ ] **2. Export clean skeletal `.fbx` files for Unreal Engine 5.9:**
  - Hide all `VFX_*` collections; recenter each Wave 2 fighter to `(0, 0, 0)`.
  - Rename each Wave 2 armature to `root` during per-character export (`root_crimson`, `root_frost`, `root_wraith`, `root_oni`, `root_kinetic`, `root_solar` → `root`; `twin_inferno` is already `root`).
  - Export base skeletal mesh + separate animation FBXs per clip.
  - Unpack 4K BaseColor/Normal textures into per-fighter `textures/` directories if needed for UE5 material authoring.
- [ ] **3. Verify two timed-out Wave 1 MP4 renders on disk:** Check `valkyrie_whip_splash.mp4` and `vanguard_rage_slash.mp4` (both hit 3-minute MCP timeouts during 100-frame rendering); re-render if truncated or corrupted.
- [ ] **4. Sync `src/data/roster.ts` timing constants** (`impactFrameTime` and `basicDurationMs`) to the verified 24 FPS Blender impact frames (largest deltas: `crimson_sovereign` 3125 vs 2420 ms, `frost_colossus` 2750/3667 vs 2580 ms, `cyber_oni` 3125 vs 2330 ms, `amethyst_wraith` 3333 vs 2660 ms, `solar_centurion` 3292–3417 vs 2750 ms, `furnace_brute` 1875 vs 2400 ms, `hazard_juggernaut` 1917 vs 2500 ms, `arachnid_assassin` 1458 vs 1950 ms, `void_striker` 1792 vs 2250 ms, `valkyrie_whip` 2542 vs 2100 ms).
- [ ] **5. Author missing `defeat` clips (all 13 fighters)** — currently no fighter has a Blender `defeat` action (`FighterStage3D.tsx` uses procedural fallback). Optionally add dedicated Wave 1 `base` attack clips (currently only `void_striker` has separate `Void_Singularity_Hold` and `Void_Pulse_Shots` actions).
- [ ] **6. Wave 1 vs Wave 2 bone naming cleanup (if sharing UE5 retargeting rigs):** Wave 1 uses mixed casing (`Root`, `Pelvis`, `Chest`, `Hand.R`/`Hand_R`), whereas Wave 2 uses standardized lowercase names (`root`, `pelvis`, `spine_01`, `spine_02`, `hand_r`, `cape_*`, plus `Neck_L`/`Head_L` and `Neck_R`/`Head_R` on `twin_inferno`).
- [ ] **7. Reconnect Blender MCP (`127.0.0.1:9876`)** before running automated batch `.glb` / `.fbx` export scripts (currently disconnected).
