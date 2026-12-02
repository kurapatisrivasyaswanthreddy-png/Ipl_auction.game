import { getStore } from '@netlify/blobs';
import type { AuctionRoom } from '../../src/types/auction';
import { handleRoomsRequest, type RoomStore } from '../../src/server/roomsApi';

/** Shared auction rooms, stored in Netlify Blobs (one JSON blob per room code). */
function blobRoomStore(): RoomStore {
  const store = getStore({ name: 'rooms', consistency: 'strong' });
  return {
    async get(code) {
      const res = await store.getWithMetadata(code, { type: 'json' });
      return res ? { room: res.data as AuctionRoom, etag: res.etag ?? null } : null;
    },
    async put(code, room, etag) {
      const result = etag ? await store.setJSON(code, room, { onlyIfMatch: etag }) : await store.setJSON(code, room, { onlyIfNew: true });
      return result.modified;
    },
  };
}

export default async (req: Request) => handleRoomsRequest(req, blobRoomStore());

export const config = { path: ['/api/rooms', '/api/rooms/*'] };
