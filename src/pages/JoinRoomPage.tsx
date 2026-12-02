import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { RoomEntry, type CreateRoomValues, type RoomEntryMode } from '../components/RoomEntry';
import { SimulateAuctionButton } from '../components/SimulateAuctionButton';
import { setIdentity } from '../lib/identity';
import { createRoom, roomExists } from '../services/auctionService';

export function JoinRoomPage() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const mode: RoomEntryMode = pathname === '/create' ? 'create' : 'join';

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function changeMode(next: RoomEntryMode) {
    setError(null);
    navigate(next === 'create' ? '/create' : '/join', { replace: true });
  }

  async function handleJoin(code: string) {
    setSubmitting(true);
    setError(null);
    try {
      if (await roomExists(code)) navigate(`/room/${code}`);
      else setError(`No room found with code ${code}. Check the code with your host.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reach the room. Try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreate(values: CreateRoomValues) {
    setSubmitting(true);
    setError(null);
    try {
      const room = await createRoom(values);
      // The host owns their franchise from the start.
      setIdentity(room.code, { teamId: values.teamId, name: values.hostName.trim().replace(/\s+/g, ' ') });
      navigate(`/room/${room.code}?team=${values.teamId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the room. Try again.');
      setSubmitting(false);
    }
  }

  return (
    <div className="container-page flex flex-col items-center py-12 sm:py-20">
      <div className="mb-8 text-center">
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
          {mode === 'join' ? 'Join an auction' : 'Create an auction'}
        </h1>
        <p className="mt-2 text-muted">
          {mode === 'join'
            ? 'Enter the six-character code, or paste the invite link.'
            : 'Name your room and pick the franchise you will own.'}
        </p>
      </div>
      <RoomEntry
        mode={mode}
        onModeChange={changeMode}
        onJoin={handleJoin}
        onCreate={handleCreate}
        submitting={submitting}
        error={error}
        onEdit={() => setError(null)}
      />
      <div className="mt-6 flex flex-col items-center gap-2 text-center">
        <p className="text-sm text-muted">No friends online? Let AI owners run a full auction for all 10 teams.</p>
        <SimulateAuctionButton />
      </div>
    </div>
  );
}
