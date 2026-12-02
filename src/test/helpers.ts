import { MOCK_ROOMS } from '../data/mockAuction';
import type { AuctionRoom } from '../types/auction';
import type { PlayerRole, SquadPlayer } from '../types/player';

let n = 0;

/** A synthetic squad player for rule tests (ids don't exist in the pool). */
export function sp(role: PlayerRole, opts: Partial<SquadPlayer> = {}): SquadPlayer {
  n++;
  const defaults: Record<PlayerRole, [number, number]> = { WK: [70, 0], BAT: [72, 10], AR: [65, 65], BOWL: [12, 75] };
  const [batting, bowling] = defaults[role];
  return {
    id: `t-${role}-${n}`,
    name: `Test ${role} ${n}`,
    role,
    country: 'India',
    isOverseas: false,
    batting,
    bowling,
    priceCr: 1,
    ...opts,
  };
}

/** A legal XI: 1 WK, 4 BAT, 2 AR, 4 BOWL, 2 overseas. */
export function legalXI(): SquadPlayer[] {
  return [
    sp('WK'),
    sp('BAT', { isOverseas: true }),
    sp('BAT'),
    sp('BAT'),
    sp('BAT'),
    sp('AR'),
    sp('AR', { isOverseas: true }),
    sp('BOWL'),
    sp('BOWL'),
    sp('BOWL'),
    sp('BOWL'),
  ];
}

/** Fresh deep copy of the demo room so tests can mutate it. */
export function demoRoom(): AuctionRoom {
  return structuredClone(MOCK_ROOMS[0]);
}
