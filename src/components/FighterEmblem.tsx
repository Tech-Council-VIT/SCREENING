import type { FighterId } from '../data/roster';

interface FighterEmblemProps {
  fighterId: FighterId;
  accentHex: string;
  className?: string;
}

export function FighterEmblem({ fighterId, accentHex, className = 'w-10 h-10' }: FighterEmblemProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      style={{ filter: `drop-shadow(0 0 6px ${accentHex}aa)` }}
      aria-hidden="true"
    >
      {fighterId === 'arc_vanguard' && (
        <>
          <polygon points="32,4 56,18 50,48 32,60 14,48 8,18" stroke={accentHex} strokeWidth="2.5" fill={`${accentHex}18`} />
          <path d="M18 26 L32 19 L46 26 L42 36 L32 32 L22 36 Z" fill={accentHex} opacity="0.95" />
          <path d="M32 34 L38 46 L32 52 L26 46 Z" fill="#f8fafc" />
          <line x1="32" y1="6" x2="32" y2="18" stroke="#f8fafc" strokeWidth="2.5" />
        </>
      )}

      {fighterId === 'furnace_brute' && (
        <>
          <polygon points="16,8 48,8 58,28 46,56 18,56 6,28" stroke={accentHex} strokeWidth="3" fill={`${accentHex}1f`} />
          <rect x="18" y="20" width="28" height="10" rx="1" fill="#0f172a" stroke={accentHex} strokeWidth="2" />
          <rect x="22" y="23" width="20" height="4" fill="#fde047" />
          <path d="M18 36 H46 L41 50 H23 Z" fill={accentHex} opacity="0.9" />
          <line x1="25" y1="36" x2="25" y2="50" stroke="#0f172a" strokeWidth="2.5" />
          <line x1="32" y1="36" x2="32" y2="50" stroke="#0f172a" strokeWidth="2.5" />
          <line x1="39" y1="36" x2="39" y2="50" stroke="#0f172a" strokeWidth="2.5" />
        </>
      )}

      {fighterId === 'arachnid_assassin' && (
        <>
          <polygon points="32,6 54,24 46,54 32,60 18,54 10,24" stroke={accentHex} strokeWidth="2" fill={`${accentHex}18`} />
          <circle cx="24" cy="27" r="4" fill={accentHex} />
          <circle cx="40" cy="27" r="4" fill={accentHex} />
          <circle cx="19" cy="36" r="2.5" fill="#f8fafc" />
          <circle cx="45" cy="36" r="2.5" fill="#f8fafc" />
          <circle cx="27" cy="37" r="2.2" fill={accentHex} />
          <circle cx="37" cy="37" r="2.2" fill={accentHex} />
          <path d="M10 18 L20 22 M54 18 L44 22 M8 38 L16 36 M56 38 L48 36" stroke={accentHex} strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}

      {fighterId === 'valkyrie_whip' && (
        <>
          <path d="M32 6 L44 22 L58 14 L46 38 L32 58 L18 38 L6 14 L20 22 Z" stroke={accentHex} strokeWidth="2.4" fill={`${accentHex}1f`} />
          <path d="M22 28 L32 20 L42 28 L32 34 Z" fill="#fdf2f8" />
          <path d="M16 48 Q32 32 48 48" stroke={accentHex} strokeWidth="2.8" strokeLinecap="round" fill="none" />
          <circle cx="32" cy="14" r="3" fill={accentHex} />
        </>
      )}

      {fighterId === 'void_striker' && (
        <>
          <circle cx="32" cy="32" r="22" stroke={accentHex} strokeWidth="2.5" strokeDasharray="8 4" fill={`${accentHex}16`} />
          <ellipse cx="32" cy="32" rx="26" ry="8" transform="rotate(-24 32 32)" stroke="#e9d5ff" strokeWidth="2" opacity="0.85" />
          <circle cx="32" cy="32" r="10" fill="#090314" stroke={accentHex} strokeWidth="2.5" />
          <path d="M12 46 L52 18" stroke="#f8fafc" strokeWidth="2.5" strokeLinecap="round" />
        </>
      )}

      {fighterId === 'hazard_juggernaut' && (
        <>
          <polygon points="32,4 56,16 56,48 32,60 8,48 8,16" stroke={accentHex} strokeWidth="2.6" fill={`${accentHex}1c`} />
          <circle cx="32" cy="32" r="6" fill="#0f172a" stroke={accentHex} strokeWidth="2.5" />
          <path d="M32 14 A18 18 0 0 1 47.6 23 L38.5 28.2 A7.5 7.5 0 0 0 32 24.5 Z" fill={accentHex} />
          <path d="M47.6 41 A18 18 0 0 1 32 50 L32 39.5 A7.5 7.5 0 0 0 38.5 35.8 Z" fill={accentHex} />
          <path d="M16.4 41 A18 18 0 0 1 16.4 23 L25.5 28.2 A7.5 7.5 0 0 0 25.5 35.8 Z" fill={accentHex} />
          <circle cx="32" cy="32" r="2.6" fill="#ecfccb" />
        </>
      )}

      {fighterId === 'crimson_sovereign' && (
        <>
          <path d="M32 6 L40 20 L58 14 L46 34 L54 50 L32 44 L10 50 L18 34 L6 14 L24 20 Z" stroke={accentHex} strokeWidth="2.4" fill={`${accentHex}22`} />
          <circle cx="32" cy="30" r="8" fill="#0f172a" stroke="#f59e0b" strokeWidth="2.2" />
          <path d="M32 16 L36 30 L32 40 L28 30 Z" fill="#fef08a" />
        </>
      )}

      {fighterId === 'frost_colossus' && (
        <>
          <polygon points="32,4 54,18 54,46 32,60 10,46 10,18" stroke={accentHex} strokeWidth="2.5" fill={`${accentHex}1c`} />
          <line x1="32" y1="8" x2="32" y2="56" stroke="#e0f2fe" strokeWidth="2.2" />
          <line x1="12" y1="20" x2="52" y2="44" stroke={accentHex} strokeWidth="2.2" />
          <line x1="52" y1="20" x2="12" y2="44" stroke={accentHex} strokeWidth="2.2" />
          <polygon points="32,20 42,32 32,44 22,32" fill="#e0f2fe" opacity="0.9" />
        </>
      )}

      {fighterId === 'amethyst_wraith' && (
        <>
          <circle cx="32" cy="28" r="18" stroke={accentHex} strokeWidth="2.5" fill="#0b0514" />
          <circle cx="32" cy="28" r="10" fill={accentHex} opacity="0.35" />
          <path d="M18 46 L26 24 L32 58 L38 24 L46 46" stroke="#e9d5ff" strokeWidth="2.2" strokeLinejoin="round" />
          <circle cx="32" cy="28" r="3.5" fill="#f8fafc" />
        </>
      )}

      {fighterId === 'cyber_oni' && (
        <>
          <path d="M14 14 L22 24 H42 L50 14 L46 30 L52 44 L32 58 L12 44 L18 30 Z" stroke={accentHex} strokeWidth="2.5" fill={`${accentHex}20`} />
          <polygon points="20,30 30,33 22,37" fill="#fef08a" />
          <polygon points="44,30 34,33 42,37" fill="#fef08a" />
          <path d="M22 46 L28 42 L32 46 L36 42 L42 46" stroke="#38bdf8" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        </>
      )}

      {fighterId === 'chrome_kinetic' && (
        <>
          <polygon points="32,4 58,32 32,60 6,32" stroke="#cbd5e1" strokeWidth="2.4" fill={`${accentHex}16`} />
          <path d="M12 32 H52" stroke={accentHex} strokeWidth="3" />
          <polygon points="24,18 36,32 24,46" stroke={accentHex} strokeWidth="2.2" fill="none" />
          <polygon points="34,18 46,32 34,46" stroke="#f8fafc" strokeWidth="2.2" fill="none" />
        </>
      )}

      {fighterId === 'solar_centurion' && (
        <>
          <circle cx="32" cy="32" r="14" stroke={accentHex} strokeWidth="2.6" fill={`${accentHex}26`} />
          <line x1="32" y1="4" x2="32" y2="14" stroke="#fef08a" strokeWidth="2.8" strokeLinecap="round" />
          <line x1="32" y1="50" x2="32" y2="60" stroke="#fef08a" strokeWidth="2.8" strokeLinecap="round" />
          <line x1="4" y1="32" x2="14" y2="32" stroke="#fef08a" strokeWidth="2.8" strokeLinecap="round" />
          <line x1="50" y1="32" x2="60" y2="32" stroke="#fef08a" strokeWidth="2.8" strokeLinecap="round" />
          <line x1="12" y1="12" x2="20" y2="20" stroke={accentHex} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="52" y1="12" x2="44" y2="20" stroke={accentHex} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="12" y1="52" x2="20" y2="44" stroke={accentHex} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="52" y1="52" x2="44" y2="44" stroke={accentHex} strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="32" cy="32" r="5" fill="#fef9c3" />
        </>
      )}

      {fighterId === 'twin_inferno' && (
        <>
          <path d="M10 18 L24 10 L32 22 L40 10 L54 18 L48 48 L32 58 L16 48 Z" stroke={accentHex} strokeWidth="2.5" fill={`${accentHex}22`} />
          <circle cx="22" cy="26" r="5" fill="#0f172a" stroke="#f59e0b" strokeWidth="2.2" />
          <circle cx="42" cy="26" r="5" fill="#0f172a" stroke="#f59e0b" strokeWidth="2.2" />
          <path d="M22 36 L32 48 L42 36" stroke="#fde047" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <circle cx="22" cy="26" r="2" fill="#fde047" />
          <circle cx="42" cy="26" r="2" fill="#fde047" />
        </>
      )}
    </svg>
  );
}
