import cors from 'cors';
import express from 'express';
import { roomsRouter } from './routes/rooms.js';

/**
 * Phase-1 API skeleton. The frontend still reads mock data through
 * `src/services/auctionService.ts`; point that service at these routes
 * once the Prisma models are migrated and seeded.
 */
const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/api/rooms', roomsRouter);

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
