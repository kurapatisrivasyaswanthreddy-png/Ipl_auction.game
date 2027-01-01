import { getTeam } from '../data/teams';
import type { AuctionRoom } from '../types/auction';
import type { Team, TeamId } from '../types/team';
import { rankByModel } from './mlRanking';

/** Everything the result picture shows, worked out before any drawing. */
export interface ResultCard {
  title: string;
  /** Where to open the full results, without https://. */
  link: string;
  rows: { rank: number | null; team: Team; owner: string; rating: string; mine: boolean }[];
  squad: { team: Team; heading: string; players: { name: string; role: string; overseas: boolean }[] } | null;
}

/** The ranking, plus one playing XI: your own team's, or the winner's if you only watched. Null before anyone is ranked. */
export function resultCard(room: AuctionRoom, myTeamId: TeamId | undefined, origin: string): ResultCard | null {
  const teams = rankByModel(room);
  if (!teams.some((t) => t.rank !== null)) return null;
  const shown = teams.find((t) => t.team.id === myTeamId && t.rank !== null) ?? teams[0];
  const team = getTeam(shown.team.id);
  return {
    title: room.name,
    link: `${origin.replace(/^https?:\/\//, '')}/room/${room.code}`,
    rows: teams.map((t) => ({ rank: t.rank, team: t.team, owner: t.participant.ownerName || 'No owner', rating: t.total.toFixed(1), mine: t.team.id === myTeamId })),
    squad: { team, heading: `${team.shortName} playing XI`, players: shown.xi.map((p) => ({ name: p.name, role: p.role, overseas: p.isOverseas })) },
  };
}

const W = 1080;
const PAD = 64;
const ROW = 84;
const PLAYER = 56;
const FONT = 'Inter, system-ui, sans-serif';
const C = { ink: '#101019', surface: '#171725', card: '#202027', line: '#2A2A36', muted: '#92929F', yellow: '#FFBF24', green: '#35D987', purple: '#A78BFA', white: '#FFFFFF' };
const MEDAL = [C.yellow, '#C9CED6', '#D08B52'];

export async function drawResult(card: ResultCard): Promise<Blob> {
  const perColumn = Math.ceil((card.squad?.players.length ?? 0) / 2);
  const rankTop = 236;
  const squadTop = rankTop + card.rows.length * (ROW + 10) + 30;
  const squadHeight = card.squad ? 100 + perColumn * PLAYER + 20 : 0;
  const H = squadTop + squadHeight + 110;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('This browser cannot make pictures');
  // The page's own font may still be loading; a system font is fine if it never arrives.
  await Promise.all(['600', '800', '900'].map((w) => document.fonts?.load(`${w} 32px Inter`))).catch(() => {});

  const box = (x: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string) => {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = 3;
      g.stroke();
    }
  };
  /** Writes one line, shortened with … to fit `max`. Returns its width. */
  const text = (s: string, x: number, y: number, size: number, weight: number, color: string, align: CanvasTextAlign = 'left', max = Infinity) => {
    g.font = `${weight} ${size}px ${FONT}`;
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = 'middle';
    let out = s;
    if (g.measureText(out).width > max) {
      let chars = Array.from(s);
      while (chars.length > 1 && g.measureText(`${chars.join('')}…`).width > max) chars = chars.slice(0, -1);
      out = `${chars.join('').trimEnd()}…`;
    }
    g.fillText(out, x, y);
    return g.measureText(out).width;
  };
  const crest = (team: Team, x: number, y: number, s: number) => {
    box(x, y, s, s, s * 0.26, team.primaryColor, `${team.secondaryColor}88`);
    text(team.shortName, x + s / 2, y + s / 2 + 1, team.shortName.length > 3 ? s * 0.28 : s * 0.33, 900, team.onPrimary, 'center');
  };

  g.fillStyle = C.ink;
  g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(160, 0, 0, 160, 0, 760);
  glow.addColorStop(0, `${card.rows[0].team.primaryColor}55`);
  glow.addColorStop(1, `${card.rows[0].team.primaryColor}00`);
  g.fillStyle = glow;
  g.fillRect(0, 0, W, 760);

  const brand = text('Auction ', PAD, 74, 34, 800, C.white);
  text('Arena', PAD + brand, 74, 34, 800, C.yellow);
  text('FINAL RANKING', W - PAD, 74, 24, 800, C.muted, 'right');
  text(card.title, PAD, 160, 60, 900, C.white, 'left', W - 2 * PAD);

  card.rows.forEach((r, i) => {
    const y = rankTop + i * (ROW + 10);
    const mid = y + ROW / 2;
    box(PAD, y, W - 2 * PAD, ROW, 20, r.mine ? C.card : C.surface, r.mine ? C.yellow : undefined);
    text(r.rank === null ? '–' : `#${r.rank}`, PAD + 62, mid, 36, 900, r.rank ? (MEDAL[r.rank - 1] ?? C.muted) : C.muted, 'center');
    crest(r.team, PAD + 120, y + 14, ROW - 28);
    const name = text(r.team.shortName, PAD + 198, mid, 34, 800, C.white);
    text(r.owner, PAD + 198 + name + 20, mid, 27, 600, C.muted, 'left', 480 - name);
    text(r.rating, W - PAD - 30, mid, 38, 900, r.rank ? C.yellow : C.muted, 'right');
  });

  if (card.squad) {
    const { team, heading, players } = card.squad;
    box(PAD, squadTop, W - 2 * PAD, squadHeight, 24, C.surface);
    crest(team, PAD + 30, squadTop + 24, 56);
    text(heading, PAD + 104, squadTop + 53, 34, 800, C.white);
    const col = (W - 2 * PAD - 60) / 2;
    players.forEach((p, i) => {
      const x = PAD + 30 + Math.floor(i / perColumn) * col;
      const y = squadTop + 100 + (i % perColumn) * PLAYER + PLAYER / 2;
      text(String(i + 1), x + 30, y, 22, 600, C.muted, 'right');
      const w = text(p.name, x + 46, y, 28, 700, C.white, 'left', col - (p.overseas ? 176 : 130));
      if (p.overseas) text('OS', x + 46 + w + 12, y, 18, 800, C.purple);
      text(p.role, x + col - 26, y, 20, 700, C.muted, 'right');
    });
  }

  text(card.link, W / 2, H - 56, 27, 700, C.green, 'center', W - 2 * PAD);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the picture'))), 'image/png'));
}
