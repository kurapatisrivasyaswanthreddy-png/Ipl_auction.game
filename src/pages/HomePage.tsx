import { Gavel, Trophy, Users } from 'lucide-react';
import { LandingHero } from '../components/LandingHero';
import { TeamLogo } from '../components/TeamLogo';
import { TEAMS } from '../data/teams';

const STEPS = [
  { icon: Users, title: 'Set up a room', text: 'Create a room, share the six-letter code and let friends claim their franchises.' },
  { icon: Gavel, title: 'Bid for players', text: 'Players come up one at a time. Outbid rivals while keeping an eye on your purse.' },
  { icon: Trophy, title: 'Build your squad', text: 'Balance keepers, batters, all-rounders and bowlers within the overseas limit.' },
];

export function HomePage() {
  return (
    <>
      <LandingHero />

      <section className="border-y border-line/70 bg-surface/50">
        <div className="container-page py-8">
          <p className="label-caps text-center">10 franchises. 1 trophy.</p>
          <ul className="mt-5 grid grid-cols-5 justify-items-center gap-3 sm:gap-4 md:grid-cols-10">
            {TEAMS.map((team) => (
              <li key={team.id}>
                <TeamLogo team={team} size="md" />
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="container-page py-16 sm:py-24">
        <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">How it works</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <div key={step.title} className="panel relative overflow-hidden p-6">
              <div
                className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full opacity-30 blur-2xl"
                style={{ background: ['#7C3AED', '#FFBF24', '#22D3EE'][i % 3] }}
                aria-hidden
              />
              <div className="flex items-center justify-between">
                <step.icon size={22} className="text-accent-yellow" />
                <span className="font-mono text-sm font-bold text-muted/60">0{i + 1}</span>
              </div>
              <h3 className="mt-5 text-lg font-bold">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{step.text}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
