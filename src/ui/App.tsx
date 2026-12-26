import { ArtistPicker, Menu } from './screens/Pulse';
import { App as CapApp } from '@capacitor/app';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { isCapacitor } from '../platform';
import { usePlayer } from '../store/player';
import { useSettings } from '../store/settings';
import { useUi, type Route, type Tab } from '../store/ui';
import { ThemeController } from '../theme/ThemeController';
import { useAccount } from '../account/store';
import { Splash } from './components/Brand';
import { Dock } from './components/Dock';
import { Modals } from './components/Modals';
import { Player } from './player/Player';
import { TitleBar, isMac } from './desktop/TitleBar';
import { isTauri } from '../platform';
import { useDesktop } from './useMedia';
import { Toasts } from './components/Toast';
import { NewYearOverlay } from './components/NewYearOverlay';
import { WhySheet } from './components/WhySheet';
import { IslandPlayer } from './components/IslandPlayer';
import { UpdateNotice } from './components/UpdateNotice';
import { Handoff } from './components/Handoff';
import { RouteView } from './screens/Detail';
import { StatsScreen } from './screens/Stats';
import { Home } from './screens/Home';
import { Likes } from './screens/Likes';
import { Profile } from './screens/Profile';
import { Search } from './screens/Search';
import { Settings } from './screens/Settings';
import { WaveScreen } from './screens/Wave';
import { DaylistScreen } from './screens/Daylist';
import { haptic } from './haptics';

const ROOTS: Record<Tab, () => React.ReactNode> = {
  home: () => <Home />,
  search: () => <Search />,
  likes: () => <Likes />,
  profile: () => <Menu />,
};

function RouteScreen({ r }: { r: Route }) {
  switch (r.name) {
    case 'account': return <Profile />;
    case 'preferences': return <ArtistPicker />;
    case 'settings':
      return <Settings section={r.section} />;
    case 'wave':
      return <WaveScreen />;
    case 'daylist':
      return <DaylistScreen />;
    case 'stats':
      return <StatsScreen />;
    default:
      return <RouteView r={r} />;
  }
}

/** Each tab keeps its own navigation stack; screens slide in like a UINavigationController. */
function TabStack({ tab }: { tab: Tab }) {
  const stack = useUi((s) => s.stacks[tab]);
  const active = useUi((s) => s.tab === tab);
  const top = stack.at(-1);
  return (
    <div className="tab-stack" style={{ position: 'absolute', inset: 0, display: active ? 'block' : 'none' }}>
      {ROOTS[tab]()}
      <AnimatePresence initial={false}>
        {stack.map((r, i) => (
          <motion.div
            key={`${i}-${r.name}`}
            style={{ position: 'absolute', inset: 0, zIndex: 10 + i, boxShadow: '-20px 0 40px rgb(0 0 0 / .4)' }}
            initial={{ x: '100%' }}
            animate={{ x: r === top ? 0 : '-25%' }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.18 }}
          >
            <RouteScreen r={r} />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function App() {
  const desktop = useDesktop();
  const showSplash = useSettings((s) => s.showSplash);
  const island = useSettings((s) => s.islandPlayer);
  useEffect(() => {
    document.documentElement.dataset.island = island ? '1' : '0';
  }, [island]);
  const [splash, setSplash] = useState(showSplash);
  const done = useCallback(() => setSplash(false), []);

  useEffect(() => {
    useAccount.getState().init();
  }, []);

  useEffect(() => {
    const back = () => {
      const p = usePlayer.getState();
      if (useUi.getState().modals.length) return useUi.getState().close(), true;
      if (p.expanded) return p.setExpanded(false), true;
      return useUi.getState().back();
    };
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.key === 'Escape' && !e.defaultPrevented) back();
      if (e.code === 'Space' && !e.defaultPrevented && !target.closest('input, textarea, select, button, [role=button], [contenteditable=true]')) {
        e.preventDefault();
        import('../player/engine').then((m) => m.togglePlay());
      }
    };
    window.addEventListener('keydown', onKey);
    const sub = isCapacitor ? CapApp.addListener('backButton', () => !back() && CapApp.minimizeApp()) : null;
    return () => {
      window.removeEventListener('keydown', onKey);
      sub?.then((s) => s.remove());
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
    <div
      className={`app sonara-shell ${desktop ? 'desk' : ''} ${isTauri && isMac ? 'mac' : ''}`}
      onPointerDownCapture={(event) => {
        const target = event.target as HTMLElement;
        const control = target.closest('button,[role="button"],[role="switch"],[role="slider"],.seg,input[type="range"]');
        if (!event.isPrimary || !control || control.matches(':disabled') || control.closest('[data-haptic="custom"]')) return;
        if (control.matches('.pl-play,.mini-play,.mini-btn,.wave-play,.wave-hero-play,.pl-transport .pl-btn')) haptic('playback');
        else if (control.matches('.nav-item,.seg,.filter-chip,.pulse-types button')) haptic('selection');
        else haptic('tap');
      }}
    >
      <ThemeController />
      {desktop && <TitleBar />}
      <main className="main">
        {(['home', 'search', 'likes', 'profile'] as Tab[]).map((t) => (
          <TabStack key={t} tab={t} />
        ))}
        {island && <IslandPlayer desktop={desktop} />}
      </main>
      <Dock showMini={!island} />
      <Player />
      <Modals />
      <Toasts />
      <WhySheet />
      <UpdateNotice />
      <Handoff />
      <NewYearOverlay />
      <AnimatePresence>{splash && <Splash key="splash" onDone={done} />}</AnimatePresence>
    </div>
    </MotionConfig>
  );
}
