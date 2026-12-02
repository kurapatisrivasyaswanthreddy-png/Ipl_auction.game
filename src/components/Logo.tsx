import { Link } from 'react-router-dom';

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2.5" aria-label="Auction Arena home">
      <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
        <rect width="32" height="32" rx="8" fill="#171725" stroke="#2A2A36" />
        <path d="M9 22 L19 12" stroke="#FFBF24" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M17 10 L22 15" stroke="#FFBF24" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="23" cy="23" r="3.5" fill="#35D987" />
      </svg>
      <span className="text-lg font-extrabold tracking-tight">
        Auction <span className="text-accent-yellow">Arena</span>
      </span>
    </Link>
  );
}
