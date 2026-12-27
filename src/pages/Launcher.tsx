import { Link } from 'react-router-dom';
import { Monitor, SlidersHorizontal, Swords, FolderOpen } from 'lucide-react';
import { ROSTER_LIST } from '../data/roster';
import { FighterEmblem } from '../components/FighterEmblem';

export function Launcher() {
  const openDualWindows = () => {
    window.open('/arena', 'robowars-arena-stage', 'noopener');
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#04070d] p-6 text-slate-100">
      <div className="bg-hex-mesh pointer-events-none absolute inset-0 opacity-40" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(6,182,212,0.18),transparent_55%),radial-gradient(ellipse_at_bottom,rgba(147,51,234,0.16),transparent_60%)]" />

      <div className="relative z-10 w-full max-w-4xl space-y-8 text-center">
        <div className="flex flex-col items-center gap-3">
          <div className="clip-hex flex h-16 w-16 items-center justify-center bg-gradient-to-br from-cyan-400 via-sky-500 to-purple-500 p-[2px] shadow-[0_0_40px_rgba(6,182,212,0.4)]">
            <div className="clip-hex flex h-full w-full items-center justify-center bg-slate-950">
              <Swords className="h-8 w-8 text-cyan-300" />
            </div>
          </div>
          <h1 className="text-metallic font-tech text-4xl font-black tracking-[0.22em] uppercase sm:text-5xl">
            ROBO WARS
          </h1>
          <p className="font-mono-tech text-xs tracking-[0.34em] text-cyan-300/90 uppercase">
            DUAL-SCREEN TOURNAMENT STAGE ENGINE
          </p>
        </div>

        {/* Dual Screen Entry Cards */}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Link
            to="/host"
            onClick={openDualWindows}
            className="clip-chamfer-lg group surface-metal flex flex-col items-center gap-3 border border-cyan-400/55 p-7 transition hover:-translate-y-1 hover:border-cyan-300 hover:shadow-[0_0_38px_rgba(6,182,212,0.35)]"
          >
            <SlidersHorizontal className="h-10 w-10 text-cyan-300 transition group-hover:scale-110" />
            <span className="font-tech text-xl font-black tracking-[0.18em] text-white">
              HOST CONSOLE
            </span>
            <span className="font-mono-tech text-xs text-slate-300">
              /host — Control laptop & soundboard (auto-opens /arena tab)
            </span>
          </Link>

          <Link
            to="/arena"
            className="clip-chamfer-lg group surface-metal flex flex-col items-center gap-3 border border-purple-400/55 p-7 transition hover:-translate-y-1 hover:border-purple-300 hover:shadow-[0_0_38px_rgba(168,85,247,0.35)]"
          >
            <Monitor className="h-10 w-10 text-purple-300 transition group-hover:scale-110" />
            <span className="font-tech text-xl font-black tracking-[0.18em] text-white">
              STAGE ARENA
            </span>
            <span className="font-mono-tech text-xs text-slate-300">
              /arena — Borderless 16:9 projector / broadcast screen
            </span>
          </Link>
        </div>

        {/* Roster Preview Strip */}
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          {ROSTER_LIST.map((f) => (
            <div
              key={f.id}
              className="clip-chamfer-sm flex flex-col items-center border bg-slate-950/80 p-3"
              style={{ borderColor: `${f.accentHex}55` }}
            >
              <FighterEmblem fighterId={f.id} accentHex={f.accentHex} className="h-9 w-9" />
              <span className="mt-1.5 truncate font-display text-xs font-extrabold tracking-wide text-slate-200 uppercase">
                {f.name}
              </span>
            </div>
          ))}
        </div>

        {/* Media Asset Hint */}
        <div className="clip-chamfer-sm mx-auto flex max-w-2xl items-center justify-center gap-2 border border-slate-800 bg-slate-950/75 px-4 py-2.5 font-mono-tech text-[11px] text-slate-400">
          <FolderOpen className="h-4 w-4 shrink-0 text-cyan-400" />
          <span>
            Drop rigged <code className="text-slate-200">public/fighters/[id]/model.glb</code> files
            (clips: <code className="text-slate-200">Idle</code>,{' '}
            <code className="text-slate-200">Finisher</code>,{' '}
            <code className="text-slate-200">Defeat</code>) to populate the live 3D bridge stage.
          </span>
        </div>
      </div>
    </div>
  );
}
