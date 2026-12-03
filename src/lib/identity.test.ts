import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearIdentity, getIdentity, lastUsedName, setIdentity } from './identity';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe('identity', () => {
  let storage: ReturnType<typeof createMemoryStorage>;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stores and retrieves identity case-insensitively by room code', () => {
    setIdentity('dmjdlb', { teamId: 'csk', name: 'Yaswanth' });
    expect(getIdentity('DMJDLB')).toEqual({ teamId: 'csk', name: 'Yaswanth' });
    expect(getIdentity('dmjdlb')).toEqual({ teamId: 'csk', name: 'Yaswanth' });
    expect(lastUsedName()).toBe('Yaswanth');
  });

  it('returns null for unknown room codes and clears only the target room', () => {
    setIdentity('ROOM1', { teamId: 'mi', name: 'Alice' });
    setIdentity('ROOM2', { teamId: 'rcb', name: 'Bob' });

    expect(getIdentity('MISSING')).toBeNull();

    clearIdentity('room1');
    expect(getIdentity('ROOM1')).toBeNull();
    expect(getIdentity('ROOM2')).toEqual({ teamId: 'rcb', name: 'Bob' });
  });

  it('handles corrupt or non-object JSON in localStorage gracefully', () => {
    storage.setItem('auction-arena.identities.v1', 'not-valid-json');
    expect(getIdentity('DMJDLB')).toBeNull();

    storage.setItem('auction-arena.identities.v1', 'null');
    expect(getIdentity('DMJDLB')).toBeNull();

    storage.setItem('auction-arena.identities.v1', '["CSK"]');
    expect(getIdentity('DMJDLB')).toBeNull();
  });

  it('handles unavailable localStorage without throwing', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
    });

    expect(() => setIdentity('ROOM1', { teamId: 'csk', name: 'Alice' })).not.toThrow();
    expect(getIdentity('ROOM1')).toBeNull();
    expect(lastUsedName()).toBe('');
    expect(() => clearIdentity('ROOM1')).not.toThrow();
  });
});
