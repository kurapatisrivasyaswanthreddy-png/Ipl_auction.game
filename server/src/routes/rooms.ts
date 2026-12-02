import { Router } from 'express';

export const roomsRouter = Router();

// TODO(phase 2): replace with Prisma queries, e.g.
// prisma.auctionRoom.findUnique({ where: { code }, include: { participants: { include: { purchases: true } } } })
roomsRouter.get('/:code', (_req, res) => {
  res.status(501).json({ error: 'Not implemented yet' });
});

roomsRouter.post('/', (_req, res) => {
  res.status(501).json({ error: 'Not implemented yet' });
});
