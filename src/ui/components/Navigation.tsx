import favouriteActive from '../../../assets/favourite-active.png?no-inline';
import favouriteInactive from '../../../assets/favourite-inactive.png?no-inline';
import mainActive from '../../../assets/main-active.png?no-inline';
import mainInactive from '../../../assets/main-inactive.png?no-inline';
import profileActive from '../../../assets/profile-active.png?no-inline';
import profileInactive from '../../../assets/profile-inactive.png?no-inline';
import searchActive from '../../../assets/search-active.png?no-inline';
import searchInactive from '../../../assets/search-inactive.png?no-inline';
import { useAccount } from '../../account/store';
import { useSurveyPending } from '../../account/survey';
import { useUi, type Tab } from '../../store/ui';
import { useLang, useT } from '../i18n';
import { IconBell, IconBooks, IconHome, IconPerson, IconSearch } from '../icons';
import { Logo } from './Brand';

export const navigation = [
  { id: 'home', Icon: IconHome },
  { id: 'search', Icon: IconSearch },
  { id: 'likes', Icon: IconBooks },
  { id: 'profile', Icon: IconPerson },
] satisfies { id: Tab; Icon: typeof IconHome }[];

const NAV_ICONS: Record<Tab, { active: string; inactive: string }> = {
  home: { active: mainActive, inactive: mainInactive },
  search: { active: searchActive, inactive: searchInactive },
  likes: { active: favouriteActive, inactive: favouriteInactive },
  profile: { active: profileActive, inactive: profileInactive },
};

export function useLibraryLabel() {
  return useLang() === 'ru' ? 'Медиатека' : 'Library';
}

export function NavigationItem({ id, mobile = false, showLabel }: (typeof navigation)[number] & { mobile?: boolean; showLabel?: boolean }) {
  const active = useUi((s) => s.tab === id);
  const t = useT();
  const library = useLibraryLabel();
  const ru = useLang() === 'ru';
  const label = id === 'profile' ? (ru ? 'Меню' : 'Menu') : id === 'likes' ? library : t(id);
  const src = NAV_ICONS[id][active ? 'active' : 'inactive'];
  const withLabel = showLabel ?? !mobile;
  return (
    <button
      className="nav-item"
      aria-label={!withLabel ? label : undefined}
      title={label}
      aria-current={active ? 'page' : undefined}
      onClick={() => useUi.getState().setTab(id)}
    >
      <img className="mobile-nav-icon" src={src} alt="" width={25} height={25} draggable={false} />
      {withLabel && <span>{label}</span>}
    </button>
  );
}

export function Wordmark() {
  return <button className="wordmark" onClick={() => useUi.getState().setTab('home')}><Logo size={28} rounded={false} /><span>sonara</span></button>;
}

export function Notifications() {
  const ru = useLang() === 'ru';
  const pending = useSurveyPending();
  return (
    <button
      className="icon-button notif-btn"
      aria-label={ru ? 'Уведомления' : 'Notifications'}
      onClick={() => useUi.getState().open({ type: 'notifications' })}
    >
      <IconBell size={22} />
      {pending && <i className="notif-dot" aria-hidden="true" />}
    </button>
  );
}

export function useAccountName() {
  return useAccount((s) => s.profile?.displayName);
}
