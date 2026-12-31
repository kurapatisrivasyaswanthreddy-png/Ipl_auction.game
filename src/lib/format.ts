import type { Player } from '../types/player';

/** 13.5 → "13.50 Cr" */
export function formatCr(value: number): string {
  return `${value.toFixed(2)} Cr`;
}

/** Short real-stats line for a player's latest IPL season, e.g. "2026: 675 runs, SR 165.8". */
export function statLine(p: Player): string | null {
  const s = p.stats?.last;
  if (!s) return null;
  const bat = `${s.runs} runs, SR ${s.sr}`;
  const bowl = `${s.wkts} wkts, econ ${s.econ.toFixed(2)}`;
  const body =
    p.role === 'BOWL' ? bowl : p.role === 'AR' ? (s.wkts > 0 ? `${s.runs} runs · ${s.wkts} wkts` : bat) : bat;
  return `${s.year}: ${body}`;
}

/** The headline number for a player in a ranking reason, e.g. "675 runs @ SR 165.8 in 2026". */
export function headlineStat(p: Player, kind: 'bat' | 'bowl'): string {
  const s = p.stats?.last;
  if (!s) return '';
  return kind === 'bat'
    ? ` (${s.runs} runs @ SR ${s.sr} in ${s.year})`
    : ` (${s.wkts} wkts, econ ${s.econ.toFixed(2)} in ${s.year})`;
}

/** Accepts a typed code or a pasted invite ("…/room/VDBKVT", "Room code VDBKVT"). */
export function normaliseRoomCode(raw: string): string {
  const found = raw.match(/room\/([A-Za-z0-9]{6})/i) ?? raw.match(/\bcode\b[\s:]*([A-Za-z0-9]{6})\b/i);
  return (found ? found[1] : raw).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}
