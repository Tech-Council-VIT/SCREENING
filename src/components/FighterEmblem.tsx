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
    </svg>
  );
}
