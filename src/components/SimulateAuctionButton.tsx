import { Gavel, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { simulateMockAuction } from '../services/auctionService';

interface SimulateAuctionButtonProps {
  className?: string;
  label?: string;
}

/** Runs a full AI mock auction in a new room and opens its replay. */
export function SimulateAuctionButton({ className = 'btn-secondary', label = 'Run a mock auction' }: SimulateAuctionButtonProps) {
  const navigate = useNavigate();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(false);

  async function run() {
    setRunning(true);
    setError(false);
    try {
      const room = await simulateMockAuction();
      navigate(`/room/${room.code}?tab=auction`);
    } catch {
      setError(true);
      setRunning(false);
    }
  }

  return (
    <button type="button" className={className} onClick={run} disabled={running} title={error ? 'Simulation failed. Try again.' : undefined}>
      {running ? <Loader2 size={18} className="animate-spin" /> : <Gavel size={18} />}
      {running ? 'Running auction…' : error ? 'Try again' : label}
    </button>
  );
}
