# ROBO WARS STAGE SYSTEM — Windows & Unreal Engine 5.9 Handoff

Production dual-engine hub combining the **React + TypeScript + React Three Fiber 3D Web Stage** (all 13 fighters) with a **ready-to-import Unreal Engine 5.9 FBX + PBR + Niagara specification package** and live Remote Control API bridge.

---

## 1. Binary Asset Sizes & Transfer Warning

| Folder | Size | Contents |
| --- | --- | --- |
| `ue5_handoff/` | **565 MB** | `ROBOWARS_UE5_MANIFEST.json` + 13 fighter folders (`5` FBXs + unpacked PBR PNG textures each) |
| `public/fighters/` | **188 MB** | 13 web-ready rigged `model.glb` files (embedded PBR + emission + animation clips) |
| **Total Binaries** | **~753 MB** | Largest single file is `22 MB` (`Normal.png`) — **0 files exceed 100 MB** |

> **Transfer Warning:** Although no individual file exceeds GitHub's 100 MB hard limit, pushing **~753 MB** of binary assets via a plain GitHub push will bloat repository history and may stall or trigger bandwidth limits. Copy `ue5_handoff/` and `public/fighters/` via **external SSD, direct LAN/SMB share, or Git LFS** (`git lfs track "*.glb" "*.fbx" "*.png"`).

---

## 2. Repository Folder Structure

```text
Screening/
├── WINDOWS_UE5_HANDOFF.md             # This guide
├── vite.config.ts                     # Dev server + /ue-remote -> http://127.0.0.1:30010 proxy
├── public/
│   └── fighters/
│       └── <fighter_id>/
│           └── model.glb              # 13 production GLBs served at /fighters/<id>/model.glb
├── ue5_handoff/
│   ├── ROBOWARS_UE5_MANIFEST.json     # Single source of truth for UE 5.9 MCP import & Niagara VFX
│   └── fighters/
│       └── <fighter_id>/
│           ├── <id>_skeletal.fbx      # Rigged mesh (root armature, Y-up, -Z forward, no leaf bones)
│           ├── <id>_basic.fbx         # Looping idle / stance animation (24 fps)
│           ├── <id>_base.fbx          # Base attack exchange animation (24 fps)
│           ├── <id>_finisher.fbx      # Ultimate finisher animation (24 fps)
│           ├── <id>_defeat.fbx        # Collapse/defeat animation ending flush near z = 0 (24 fps)
│           └── textures/              # Unpacked PBR PNG maps (BaseColor, Normal, Roughness, Metallic, Emission)
└── src/
    ├── data/roster.ts                 # All 13 fighters (RW-01..RW-13), move names, accents, clips
    ├── lib/
    │   ├── stageChannel.ts            # BroadcastChannel('robowars-stage') dual-tab sync + outputEngine
    │   ├── sfxEngine.ts               # Master-processed layered combat SFX + WAV sample override
    │   └── ueRemoteBridge.ts          # Typed PUT client for UE 5.9 Remote Control API
    ├── components/
    │   ├── ArenaBridgeScene.tsx       # Snowy cyberpunk 3D bridge, wet asphalt, fog, soft snow
    │   ├── FighterStage3D.tsx         # Pure SkeletonUtils.clone + AnimationMixer .glb fighter renderer
    │   ├── FinisherVfx3D.tsx          # Bone-anchored additive shader VFX for all 13 fighters
    │   ├── FighterEmblem.tsx          # Custom geometric SVG emblems for all 13 fighters
    │   └── StageHud.tsx               # Clean cinematic header (no health bars / no HP sliders)
    └── pages/
        ├── HostPanel.tsx              # Operator dashboard (/host): Wave filters, Output Engine toggle
        └── ArenaStage.tsx             # Borderless 16:9 stage display (/arena)
```

---

## 3. Running the Production Hub on Windows

Requires **Node.js 20+** and **npm**.

```powershell
cd Screening
npm install
npm run dev
```

Open both tabs in Chrome / Edge:
- **Operator Control Dashboard:** `http://localhost:5173/host`
- **Borderless 16:9 Web 3D Stage:** `http://localhost:5173/arena`

To verify a production build locally:

```powershell
npx tsc --noEmit
npm run build
```

> **Note:** Optional studio `.wav` foley overrides can be placed in `public/audio/sfx/` (`whoosh.wav`, `charge_riser.wav`, `hit_heavy.wav`, `hit_blade.wav`, `hit_energy.wav`, `hit_ice.wav`, `hit_whip.wav`, `hit_fire.wav`, `hit_kinetic.wav`, `hit_solar.wav`, `ko_impact.wav`, `victory_sting.wav`). When absent, `src/lib/sfxEngine.ts` automatically runs its 3-layer procedural combat foley engine through a master compressor, limiter, and dark steel bridge reverb bus.

---

## 4. Unreal Engine 5.9 Remote Control API Setup

`vite.config.ts` proxies all requests from `/ue-remote/*` directly to **`http://127.0.0.1:30010/*`** (loopback only, strips the `/ue-remote` prefix) so `/host` never hits browser CORS restrictions.

1. In Unreal Engine 5.9, open **Edit → Plugins** and enable **Remote Control API**.
2. Confirm the Remote Control HTTP server runs on default loopback **`127.0.0.1:30010`** (verify `http://127.0.0.1:30010/remote/info` responds with HTTP `200`).
3. Create a **Remote Control Preset** named exactly:
   - **`RoboWarsPreset`**
4. Expose these 5 Blueprint functions inside `RoboWarsPreset` matching `src/lib/ueRemoteBridge.ts`:

| Function Name | Parameters | Triggered By |
| --- | --- | --- |
| `SelectFighter` | `Side` (`"P1"` \| `"P2"`), `FighterId` (string), `TeamName` (string) | Selecting a fighter in `/host` |
| `StartIntro` | `P1FighterId`, `P2FighterId`, `TeamAName`, `TeamBName`, `Round` (int) | Locking teams & launching intro |
| `PlayMatchAftermath` | `WinnerSide` (`"P1"` \| `"P2"`), `P1FighterId`, `P2FighterId`, `SfxEnabled` (bool) | Triggering Team A / Team B win |
| `ResetStage` | *(none)* | Resetting the match |
| `ToggleAudio` | `Muted` (bool), `SfxEnabled` (bool), `Volume` (float `0.0–1.0`) | Master SFX toggle & volume |

5. In `/host`, switch **Output Engine** from **`WEB 3D STAGE`** to **`UNREAL ENGINE 5.9`**. The live `UE 5.9 ONLINE / OFFLINE` indicator polls `/ue-remote/remote/info`.

---

## 5. Pointing Antigravity in UE 5.9 at the Manifest

Open your UE 5.9 project on Windows with Antigravity connected to Unreal MCP, copy/mount this `Screening` folder locally, and run this prompt:

```text
Read <PATH_TO_SCREENING>\ue5_handoff\ROBOWARS_UE5_MANIFEST.json as the single source of truth.

For all 13 fighters (RW-01 through RW-13):
1. Import ueSkeletalFbx into /Game/RoboWars/Fighters/<id>/ as a Skeletal Mesh (preserve all joints including cape chains and twin_inferno Neck_L/Head_L + Neck_R/Head_R).
2. Import all 4 animation FBXs (basic, base, finisher, defeat) from ueAnimFbxs against that fighter's Skeleton at 24 fps.
3. Import all PNGs from ueTexturesDir (sRGB ON for BaseColor & Emission; sRGB OFF / Linear for Normal, Roughness, Metallic) and wire a clean Principled PBR Material Instance matching accentHex & secondaryHex.
4. Create the listed VFX sockets on the Skeleton and build a Niagara system per fighter using its exact niagaraVfxSpec, impactFrame, and durationSeconds.
5. Wire a Level Blueprint / Stage Controller Actor exposing SelectFighter, StartIntro, PlayMatchAftermath, ResetStage, and ToggleAudio via Remote Control Preset "RoboWarsPreset" on 127.0.0.1:30010.
```

---

## 6. Verified 13-Fighter Inventory Snapshot

| Code | ID | Wave | GLB Size | Embedded GLB Clips | UE5 FBXs | Textures | `defeat` Verified |
| --- | --- | :---: | ---: | --- | :---: | :---: | :---: |
| RW-01 | `arc_vanguard` | 1 | 16.63 MB | `basic, finisher, defeat` | 5 | 6 | YES |
| RW-02 | `furnace_brute` | 1 | 7.88 MB | `basic, finisher, defeat` | 5 | 3 | YES |
| RW-03 | `arachnid_assassin` | 1 | 7.55 MB | `basic, finisher, defeat` | 5 | 4 | YES |
| RW-04 | `valkyrie_whip` | 1 | 7.52 MB | `basic, finisher, defeat` | 5 | 3 | YES |
| RW-05 | `void_striker` | 1 | 9.96 MB | `basic, finisher, defeat` | 5 | 4 | YES |
| RW-06 | `hazard_juggernaut` | 1 | 15.02 MB | `basic, finisher, defeat` | 5 | 5 | YES |
| RW-07 | `crimson_sovereign` | 2 | 15.40 MB | `basic, base, finisher, defeat` | 5 | 5 | YES |
| RW-08 | `frost_colossus` | 2 | 16.09 MB | `basic, base, finisher, defeat` | 5 | 5 | YES |
| RW-09 | `amethyst_wraith` | 2 | 16.40 MB | `basic, base, finisher, defeat` | 5 | 5 | YES |
| RW-10 | `cyber_oni` | 2 | 13.37 MB | `basic, base, finisher, defeat` | 5 | 5 | YES |
| RW-11 | `chrome_kinetic` | 2 | 13.51 MB | `basic, base, finisher, defeat` | 5 | 5 | YES |
| RW-12 | `solar_centurion` | 2 | 15.63 MB | `basic, base, finisher, defeat` | 5 | 5 | YES |
| RW-13 | `twin_inferno` | 2 | 16.06 MB | `basic, base, finisher, defeat` | 5 | 5 | YES |
