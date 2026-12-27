import type { RefObject } from 'react';
import type { Fighter } from '../data/roster';
import { STAGE_NAME, type PlayerSide } from '../lib/stageChannel';

interface StageHudProps {
  p1Fighter: Fighter;
  p2Fighter: Fighter;
  teamAName: string;
  teamBName: string;
  round: number;
  winnerSide: PlayerSide | null;
  koLanded: boolean;
  hudContainerRef?: RefObject<HTMLDivElement | null>;
  className?: string;
}

export function StageHud({
  p1Fighter,
  p2Fighter,
  teamAName,
  teamBName,
  round,
  winnerSide,
  koLanded,
  hudContainerRef,
  className = '',
}: StageHudProps) {
  const p1Won = koLanded && winnerSide === 'P1';
  const p1Lost = koLanded && winnerSide === 'P2';
  const p2Won = koLanded && winnerSide === 'P2';
  const p2Lost = koLanded && winnerSide === 'P1';

  return (
    <div
      ref={hudContainerRef}
      className={`pointer-events-none absolute top-0 right-0 left-0 z-40 px-[3.2%] pt-[2.2%] ${className}`}
    >
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
        {/* LEFT — P1 / TEAM A (Clean aftermath nameplate, zero health bars) */}
        <div
          className={`flex flex-col items-start transition-all duration-500 ${
            p1Lost ? 'opacity-35 grayscale' : 'opacity-100'
          }`}
        >
          <div className="flex items-center gap-2">
            <span
              className="clip-chamfer-sm border px-2 py-0.5 font-mono-tech text-[0.72vw] font-bold tracking-[0.2em] uppercase transition-all duration-500"
              style={{
                borderColor: p1Lost ? 'rgba(100,116,139,0.5)' : `${p1Fighter.accentHex}cc`,
                backgroundColor: p1Won
                  ? `${p1Fighter.accentHex}38`
                  : p1Lost
                    ? 'rgba(15,23,42,0.5)'
                    : `${p1Fighter.accentHex}1e`,
                color: p1Lost ? '#94a3b8' : p1Fighter.accentHex,
                boxShadow: p1Won ? `0 0 18px ${p1Fighter.accentHex}77` : undefined,
              }}
            >
              {teamAName}
            </span>
            {p1Won && (
              <span
                className="clip-chamfer-sm px-2 py-0.5 font-tech text-[0.6vw] font-black tracking-[0.22em] text-slate-950 uppercase"
                style={{
                  backgroundColor: p1Fighter.accentHex,
                  boxShadow: `0 0 14px ${p1Fighter.accentHex}aa`,
                }}
              >
                WINNER
              </span>
            )}
          </div>

          <div
            className="mt-1 font-display text-[2.2vw] leading-none font-black tracking-[0.06em] uppercase transition-all duration-500"
            style={{
              color: p1Lost ? '#94a3b8' : p1Won ? p1Fighter.accentHex : '#ffffff',
              textShadow: p1Won
                ? `0 0 26px ${p1Fighter.accentHex}99, 0 3px 12px rgba(0,0,0,0.95)`
                : '0 3px 12px rgba(0,0,0,0.95)',
            }}
          >
            {p1Fighter.name}
          </div>

          {/* Thin 2px accent underline (decorative only, not a health bar) */}
          <div
            className="mt-1.5 h-[2px] w-[64%] max-w-[260px] transition-all duration-500"
            style={{
              background: p1Lost
                ? 'linear-gradient(90deg, rgba(100,116,139,0.55) 0%, transparent 100%)'
                : `linear-gradient(90deg, ${p1Fighter.accentHex} 0%, transparent 100%)`,
              boxShadow: p1Won ? `0 0 12px ${p1Fighter.accentHex}` : undefined,
            }}
          />

          <div className="mt-1 flex items-center gap-2">
            <span
              className="h-1.5 w-1.5 rounded-full transition-colors duration-500"
              style={{
                backgroundColor: p1Lost ? '#64748b' : p1Fighter.accentHex,
                boxShadow: p1Lost ? undefined : `0 0 8px ${p1Fighter.accentHex}`,
              }}
            />
            <span className="font-mono-tech text-[0.62vw] tracking-[0.22em] text-slate-300/90 uppercase drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
              P1 · {p1Fighter.code} · {p1Fighter.sub}
            </span>
          </div>
        </div>

        {/* CENTER — METALLIC VS HEXAGON & ROUND INDICATOR */}
        <div className="flex flex-col items-center">
          <div className="relative flex h-[4.6vw] max-h-18 min-h-12 w-[4.6vw] max-w-18 min-w-12 items-center justify-center">
            <div className="clip-hex absolute inset-0 bg-gradient-to-b from-slate-200 via-slate-500 to-slate-800 shadow-[0_0_24px_rgba(0,0,0,0.9)]" />
            <div className="clip-hex absolute inset-[3px] flex flex-col items-center justify-center bg-[#060c18]">
              <span className="text-metallic font-tech text-[1.65vw] leading-none font-black italic tracking-tight">
                VS
              </span>
            </div>
          </div>

          <div className="clip-chamfer-sm -mt-1.5 border border-slate-500/70 bg-slate-950/95 px-3 py-0.5 text-center shadow-lg">
            <span className="font-tech text-[0.7vw] font-bold tracking-[0.22em] text-amber-300">
              ROUND {round}
            </span>
          </div>

          <div className="mt-1 font-mono-tech text-[0.54vw] tracking-[0.22em] text-sky-200/70 uppercase drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            {STAGE_NAME}
          </div>
        </div>

        {/* RIGHT — P2 / TEAM B (Unmirrored, right-aligned) */}
        <div
          className={`flex flex-col items-end text-right transition-all duration-500 ${
            p2Lost ? 'opacity-35 grayscale' : 'opacity-100'
          }`}
        >
          <div className="flex items-center gap-2">
            {p2Won && (
              <span
                className="clip-chamfer-sm px-2 py-0.5 font-tech text-[0.6vw] font-black tracking-[0.22em] text-slate-950 uppercase"
                style={{
                  backgroundColor: p2Fighter.accentHex,
                  boxShadow: `0 0 14px ${p2Fighter.accentHex}aa`,
                }}
              >
                WINNER
              </span>
            )}
            <span
              className="clip-chamfer-sm border px-2 py-0.5 font-mono-tech text-[0.72vw] font-bold tracking-[0.2em] uppercase transition-all duration-500"
              style={{
                borderColor: p2Lost ? 'rgba(100,116,139,0.5)' : `${p2Fighter.accentHex}cc`,
                backgroundColor: p2Won
                  ? `${p2Fighter.accentHex}38`
                  : p2Lost
                    ? 'rgba(15,23,42,0.5)'
                    : `${p2Fighter.accentHex}1e`,
                color: p2Lost ? '#94a3b8' : p2Fighter.accentHex,
                boxShadow: p2Won ? `0 0 18px ${p2Fighter.accentHex}77` : undefined,
              }}
            >
              {teamBName}
            </span>
          </div>

          <div
            className="mt-1 font-display text-[2.2vw] leading-none font-black tracking-[0.06em] uppercase transition-all duration-500"
            style={{
              color: p2Lost ? '#94a3b8' : p2Won ? p2Fighter.accentHex : '#ffffff',
              textShadow: p2Won
                ? `0 0 26px ${p2Fighter.accentHex}99, 0 3px 12px rgba(0,0,0,0.95)`
                : '0 3px 12px rgba(0,0,0,0.95)',
            }}
          >
            {p2Fighter.name}
          </div>

          {/* Thin 2px accent underline (decorative only, not a health bar) */}
          <div
            className="mt-1.5 h-[2px] w-[64%] max-w-[260px] transition-all duration-500"
            style={{
              background: p2Lost
                ? 'linear-gradient(270deg, rgba(100,116,139,0.55) 0%, transparent 100%)'
                : `linear-gradient(270deg, ${p2Fighter.accentHex} 0%, transparent 100%)`,
              boxShadow: p2Won ? `0 0 12px ${p2Fighter.accentHex}` : undefined,
            }}
          />

          <div className="mt-1 flex items-center gap-2">
            <span className="font-mono-tech text-[0.62vw] tracking-[0.22em] text-slate-300/90 uppercase drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
              {p2Fighter.sub} · {p2Fighter.code} · P2
            </span>
            <span
              className="h-1.5 w-1.5 rounded-full transition-colors duration-500"
              style={{
                backgroundColor: p2Lost ? '#64748b' : p2Fighter.accentHex,
                boxShadow: p2Lost ? undefined : `0 0 8px ${p2Fighter.accentHex}`,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
