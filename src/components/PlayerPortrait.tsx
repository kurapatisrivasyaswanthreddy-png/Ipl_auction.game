import { useState } from 'react';
import { PLAYER_PHOTOS } from '../data/playerPhotos';
import type { Player } from '../types/player';

/** Two colours per country, for the abstract portraits. */
const COUNTRY_COLORS: Record<string, [string, string]> = {
  India: ['#1E5BD8', '#FF8A1F'],
  Australia: ['#F5C518', '#0E7A43'],
  England: ['#1D3C8F', '#E0323C'],
  'South Africa': ['#0B7A4B', '#F4C430'],
  'New Zealand': ['#111827', '#9CA3AF'],
  'West Indies': ['#7A1631', '#F2B705'],
  'Sri Lanka': ['#1A3A8F', '#F4B400'],
  Afghanistan: ['#1F4FBF', '#D7263D'],
  Pakistan: ['#0B6B3A', '#A7F3D0'],
  Bangladesh: ['#0A6E4F', '#E63946'],
};
const FALLBACK: [string, string] = ['#6D28D9', '#22D3EE'];
/** A third colour per player, so team-mates from one country don't all look alike. */
const ACCENTS = ['#F472B6', '#22D3EE', '#A3E635', '#A78BFA', '#FB7185', '#34D399', '#FDE047', '#60A5FA'];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Small deterministic random numbers, so each player always gets the same picture. */
function rng(seed: number) {
  let t = seed;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

interface Props {
  player: Pick<Player, 'id' | 'name' | 'country' | 'role'>;
  size?: number;
  className?: string;
  /** Show the photo credit under a real photo. */
  showCredit?: boolean;
}

/**
 * The player's face on the block: a freely licensed photo where we have one,
 * otherwise an abstract portrait drawn from his name, country and role.
 */
export function PlayerPortrait({ player, size = 160, className = '', showCredit = false }: Props) {
  const photo = PLAYER_PHOTOS[player.id];
  // 0: thumbnail, 1: the original file (Commons makes no 330px thumbnail of a smaller file), 2: give up.
  const [attempt, setAttempt] = useState(0);
  if (!photo || attempt > 1) return <AbstractPortrait player={player} size={size} className={className} />;
  return (
    <figure className={`relative m-0 shrink-0 ${className}`} style={{ width: className.includes('w-full') ? undefined : size }}>
      <img
        src={attempt === 0 ? photo.url : photo.original}
        alt={player.name}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setAttempt((a) => a + 1)}
        className="aspect-square h-full w-full rounded-full bg-white/10 object-cover"
        style={{ objectPosition: 'center 20%' }}
      />
      {showCredit && (
        <figcaption className="absolute inset-x-0 -bottom-6 truncate text-center text-[10px] text-muted" title={`Photo: ${photo.credit}, ${photo.license}`}>
          <a href={photo.source} target="_blank" rel="noreferrer noopener" className="hover:text-white">
            Photo: {photo.credit} · {photo.license}
          </a>
        </figcaption>
      )}
    </figure>
  );
}

export function AbstractPortrait({ player, size = 160, className = '' }: Omit<Props, 'showCredit'>) {
  const [a, b] = COUNTRY_COLORS[player.country] ?? FALLBACK;
  const seed = hash(player.id);
  const rand = rng(seed);
  const c = ACCENTS[seed % ACCENTS.length];
  const id = `pp-${player.id}`;
  const shapes = Array.from({ length: 5 }, (_, i) => {
    const kind = Math.floor(rand() * 3);
    const x = 10 + rand() * 80;
    const y = 10 + rand() * 80;
    const r = 14 + rand() * 30;
    const rot = rand() * 360;
    const fill = [a, b, c][i % 3];
    const opacity = 0.35 + rand() * 0.4;
    if (kind === 0) return <circle key={i} cx={x} cy={y} r={r} fill={fill} opacity={opacity} />;
    if (kind === 1)
      return <rect key={i} x={x - r / 2} y={y - r / 2} width={r} height={r} rx={r * 0.18} fill={fill} opacity={opacity} transform={`rotate(${rot} ${x} ${y})`} />;
    return <path key={i} d={`M ${x} ${y - r / 1.4} L ${x + r / 1.4} ${y + r / 2} L ${x - r / 1.4} ${y + r / 2} Z`} fill={fill} opacity={opacity} transform={`rotate(${rot} ${x} ${y})`} />;
  });
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={`shrink-0 ${className}`} role="img" aria-label={player.name}>
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
        <clipPath id={`${id}-clip`}>
          <circle cx="50" cy="50" r="50" />
        </clipPath>
        <filter id={`${id}-blur`}>
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      <g clipPath={`url(#${id}-clip)`}>
        <rect width="100" height="100" fill={`url(#${id}-bg)`} />
        {/* Blur only on big portraits: long lists of small ones stay cheap on phones. */}
        <g filter={size >= 80 ? `url(#${id}-blur)` : undefined} style={{ mixBlendMode: 'screen' }}>
          {shapes}
        </g>
        <rect width="100" height="100" fill="#0b0b14" opacity="0.2" />
        <text x="50" y={size >= 60 ? 57 : 61} textAnchor="middle" fontSize={size >= 60 ? 30 : 34} fontWeight="900" fill="white" style={{ letterSpacing: '-1px', fontFamily: 'Inter, system-ui, sans-serif' }}>
          {initials(player.name)}
        </text>
        {size >= 60 && <text x="50" y="76" textAnchor="middle" fontSize="8" fontWeight="800" fill="white" opacity="0.8" style={{ letterSpacing: '2px', fontFamily: 'Inter, system-ui, sans-serif' }}>
          {player.role}
        </text>}
      </g>
    </svg>
  );
}
