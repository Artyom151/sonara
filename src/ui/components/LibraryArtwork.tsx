import type { Track } from '../../core/types';
import { IconDownload, IconHeart } from '../icons';
import { Art } from './controls';

export function LibraryArtwork({ tracks, kind }: { tracks: Track[]; kind: 'liked' | 'downloads' }) {
  const covers = new Map<string, string>();
  for (const track of tracks) {
    const url = track.artworkLarge || track.artwork;
    if (url && !covers.has(url)) covers.set(url, track.key);
    if (covers.size === 3) break;
  }
  const Icon = kind === 'liked' ? IconHeart : IconDownload;
  return (
    <div className={`collection-art collection-art-${kind}`} aria-hidden="true">
      {covers.size > 0 ? (
        <div className="collection-sleeves">{[...covers].map(([url, key]) => <Art key={url} src={url} seed={key} />)}</div>
      ) : <div className="collection-grooves"><Icon size={34} /></div>}
      {covers.size > 0 && <span className="collection-symbol"><Icon size={19} filled /></span>}
    </div>
  );
}
