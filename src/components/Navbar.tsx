import { Menu, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { DEMO_ROOM_CODE } from '../data/mockAuction';
import { Logo } from './Logo';

const LINKS = [
  { to: '/', label: 'Home' },
  { to: '/join', label: 'Join Auction' },
  { to: `/room/${DEMO_ROOM_CODE}`, label: 'Demo Room' },
];

export function Navbar() {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `text-sm font-semibold transition-colors ${isActive ? 'text-white' : 'text-muted hover:text-white'}`;

  return (
    <nav className="sticky top-[env(safe-area-inset-top,0px)] z-30 border-b border-line/70 bg-ink/90 backdrop-blur">
      <div className="container-page flex h-16 items-center justify-between">
        <Logo />

        <div className="hidden items-center gap-8 md:flex">
          {LINKS.map((l) => (
            <NavLink key={l.to} to={l.to} end className={linkClass}>
              {l.label}
            </NavLink>
          ))}
          <Link to="/create" className="btn-primary min-h-[40px] px-4">
            Create Auction
          </Link>
        </div>

        <button
          type="button"
          className="grid h-11 w-11 place-items-center rounded-xl text-muted hover:text-white md:hidden"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {open && (
        <div className="border-t border-line bg-ink md:hidden">
          <div className="container-page flex flex-col gap-1 py-3">
            {LINKS.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end
                className={({ isActive }) =>
                  `rounded-xl px-3 py-3 text-base font-semibold ${isActive ? 'bg-surface text-white' : 'text-muted'}`
                }
              >
                {l.label}
              </NavLink>
            ))}
            <Link to="/create" className="btn-primary mt-2">
              Create Auction
            </Link>
          </div>
        </div>
      )}
    </nav>
  );
}
