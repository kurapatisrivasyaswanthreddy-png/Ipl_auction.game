import { ArrowRight, LogIn } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DEMO_ROOM_CODE, MOCK_ROOMS } from '../data/mockAuction';
import { formatCr } from '../lib/format';
import { getTopBuys } from '../lib/squad';
import { OverseasBadge } from './OverseasBadge';
import { SimulateAuctionButton } from './SimulateAuctionButton';
import { TeamLogo } from './TeamLogo';

/** Faint cricket-ground linework: boundary, 30-yard circle and pitch. */
function GroundBackdrop() {
  return (
    <svg
      className="pointer-events-none absolute left-1/2 top-1/2 h-[900px] w-[900px] -translate-x-1/2 -translate-y-1/2 opacity-[0.07]"
      viewBox="0 0 900 900"
      fill="none"
      aria-hidden
    >
      <ellipse cx="450" cy="450" rx="440" ry="420" stroke="white" strokeWidth="2" />
      <ellipse cx="450" cy="450" rx="250" ry="235" stroke="white" strokeWidth="1.5" strokeDasharray="6 10" />
      <rect x="430" y="370" width="40" height="160" rx="3" stroke="white" strokeWidth="1.5" />
      <line x1="422" y1="390" x2="478" y2="390" stroke="white" strokeWidth="1.5" />
      <line x1="422" y1="510" x2="478" y2="510" stroke="white" strokeWidth="1.5" />
    </svg>
  );
}

export function LandingHero() {
  const demoRoom = MOCK_ROOMS.find((r) => r.code === DEMO_ROOM_CODE);
  const topBuys = demoRoom ? getTopBuys(demoRoom, 5) : [];

  return (
    <section className="relative overflow-hidden">
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(ellipse 70% 50% at 50% 0%, #1d1d33 0%, transparent 70%)' }}
        aria-hidden
      />
      <GroundBackdrop />

      <div className="container-page relative grid items-center gap-12 py-16 sm:py-24 lg:grid-cols-[1.15fr_1fr] lg:gap-16 lg:py-28">
        <div>
          <p className="label-caps text-accent-yellow">Multiplayer cricket auction</p>
          <h1 className="mt-4 text-[40px] font-black leading-[1.02] tracking-tight sm:text-6xl lg:text-[68px]">
            YOUR AUCTION.
            <br />
            YOUR TEAM.
            <br />
            <span className="text-accent-yellow">YOUR CHAMPIONSHIP.</span>
          </h1>
          <p className="mt-6 max-w-lg text-base leading-relaxed text-muted sm:text-lg">
            Gather your friends, claim a franchise and bid for the players you want. Every team starts with a 120 Cr
            purse. Spend it wisely and build the squad that wins the title.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link to="/create" className="btn-primary h-12 px-6 text-base">
              Create Auction <ArrowRight size={18} />
            </Link>
            <Link to="/join" className="btn-secondary h-12 px-6 text-base">
              <LogIn size={18} /> Join Auction
            </Link>
          </div>
          <div className="mt-3">
            <SimulateAuctionButton className="btn-ghost -ml-3 text-sm" label="Or watch an AI mock auction" />
          </div>
        </div>

        {topBuys.length > 0 && (
          <div className="panel p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">Top buys</p>
              <Link to={`/room/${DEMO_ROOM_CODE}`} className="text-xs font-semibold text-muted hover:text-white">
                Room {DEMO_ROOM_CODE} →
              </Link>
            </div>
            <div className="mb-3 mt-3 h-px bg-line" />
            <ul className="flex flex-col gap-2">
              {topBuys.map(({ player, team }) => (
                <li key={player.id} className="flex items-center gap-3 rounded-xl bg-card px-3 py-2.5">
                  <TeamLogo team={team} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{player.name}</span>
                  {player.isOverseas && <OverseasBadge />}
                  <span className="text-sm font-bold tabular-nums text-accent-green">{formatCr(player.priceCr)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
