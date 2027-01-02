import { Link } from 'react-router-dom';
import { Logo } from './Logo';

export function Footer() {
  return (
    <footer className="mt-auto border-t border-line/70">
      <div className="container-page flex flex-col gap-6 py-10 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-sm">
          <Logo />
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Run a cricket player auction with friends. Pick a franchise, manage your purse and build your squad.
          </p>
        </div>
        <div className="flex gap-10 text-sm">
          <div className="flex flex-col gap-2.5">
            <span className="label-caps">Play</span>
            <Link to="/create" className="text-muted hover:text-white">Create Auction</Link>
            <Link to="/join" className="text-muted hover:text-white">Join Auction</Link>
          </div>
        </div>
      </div>
      <div className="border-t border-line/70">
        <p className="container-page py-5 text-xs leading-relaxed text-muted/80">
          © {new Date().getFullYear()} Auction Arena. A fan-made auction simulator, not affiliated with the IPL, BCCI or any
          franchise. Team names are used for identification only. Player statistics from{' '}
          <a href="https://cricsheet.org" target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-white hover:underline">
            Cricsheet
          </a>{' '}
          (ODC-BY 1.0). Player photos from Wikimedia Commons under open licences:{' '}
          <Link to="/credits" className="underline-offset-2 hover:text-white hover:underline">
            photo credits
          </Link>
          .
        </p>
      </div>
    </footer>
  );
}
