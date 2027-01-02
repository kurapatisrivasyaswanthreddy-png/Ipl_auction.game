import { PLAYERS } from '../data/players';
import { PLAYER_PHOTOS } from '../data/playerPhotos';
import { PlayerPortrait } from '../components/PlayerPortrait';

/** Every player photo with its author, licence and Commons page, as the licences ask. */
export function CreditsPage() {
  const withPhoto = PLAYERS.filter((p) => PLAYER_PHOTOS[p.id]).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="container-page py-10 sm:py-14">
      <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Photo credits</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        {withPhoto.length} of {PLAYERS.length} players have a freely licensed photo from Wikimedia Commons. Each is shown under its licence (CC0, CC BY, CC BY-SA, public
        domain, or the Government Open Data License India for photos from Indian government offices); follow the link for the full terms. Photos were not changed except for cropping to a circle. The other players get an abstract portrait.
      </p>
      <ul className="mt-8 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {withPhoto.map((p) => {
          const photo = PLAYER_PHOTOS[p.id];
          return (
            <li key={p.id} className="panel flex items-center gap-3 p-3">
              <PlayerPortrait player={p} size={44} />
              <span className="min-w-0 text-sm">
                <span className="block truncate font-semibold">{p.name}</span>
                <a href={photo.source} target="_blank" rel="noreferrer noopener" className="block truncate text-xs text-muted hover:text-white" title={photo.credit}>
                  {photo.credit} · {photo.license}
                </a>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
