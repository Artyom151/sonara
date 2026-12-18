import { useLibrary } from '../../store/library';
import { useUi, type Route } from '../../store/ui';
import { MiniPlayer } from '../components/Dock';
import { navigation, NavigationItem, Wordmark } from '../components/Navigation';
import { useT } from '../i18n';
import { IconDownload, IconHeart, IconMusicList, IconPlus } from '../icons';

export function Rail() {
  const t = useT();
  const playlists = useLibrary((s) => s.playlists);
  const stack = useUi((s) => s.stacks.likes);
  const tab = useUi((s) => s.tab);
  const go = (route: Route) => useUi.setState((s) => ({ tab: 'likes', stacks: { ...s.stacks, likes: [route] } }));
  return (
    <aside className="sidebar">
      <Wordmark />
      <nav className="sidebar-links">
        {navigation.slice(0, 3).map((item) => <NavigationItem key={item.id} {...item} />)}
        <button className="nav-item" aria-current={tab === 'likes' && stack.at(-1)?.name === 'liked' ? 'page' : undefined} onClick={() => go({ name: 'liked' })}>
          <IconHeart size={22} />{t('likedSongs')}
        </button>
        <button className="nav-item" aria-current={tab === 'likes' && stack.at(-1)?.name === 'downloads' ? 'page' : undefined} onClick={() => go({ name: 'downloads' })}>
          <IconDownload size={22} />{t('downloads')}
        </button>
      </nav>
      <div className="sidebar-playlists">
        <header><h2>{t('playlists')}</h2><button className="icon-button" aria-label={t('newPlaylist')} onClick={() => useUi.getState().open({ type: 'createPlaylist' })}><IconPlus size={18} /></button></header>
        {playlists.map((playlist) => <button key={playlist.id} className="nav-item" onClick={() => go({ name: 'local', id: playlist.id })}><IconMusicList size={18} /><span>{playlist.title}</span></button>)}
      </div>
      <MiniPlayer />
    </aside>
  );
}
