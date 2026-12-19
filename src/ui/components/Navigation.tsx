import favouriteActive from '../../../assets/favourite-active.png?no-inline';
import favouriteInactive from '../../../assets/favourite-inactive.png?no-inline';
import mainActive from '../../../assets/main-active.png?no-inline';
import mainInactive from '../../../assets/main-inactive.png?no-inline';
import profileActive from '../../../assets/profile-active.png?no-inline';
import profileInactive from '../../../assets/profile-inactive.png?no-inline';
import searchActive from '../../../assets/search-active.png?no-inline';
import searchInactive from '../../../assets/search-inactive.png?no-inline';
import { useAccount } from '../../account/store';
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

export function useLibraryLabel() {
  return useLang() === 'ru' ? 'Медиатека' : 'Library';
}

export function NavigationItem({ id, Icon, mobile = false }: (typeof navigation)[number] & { mobile?: boolean }) {
  const active = useUi((s) => s.tab === id && (mobile || !s.stacks[id].length));
  const t = useT();
  const library = useLibraryLabel();
  const label = id === 'likes' ? library : t(id);
  const mobileIcons: Record<Tab, { active: string; inactive: string }> = {
    home: { active: mainActive, inactive: mainInactive },
    search: { active: searchActive, inactive: searchInactive },
    likes: { active: favouriteActive, inactive: favouriteInactive },
    profile: { active: profileActive, inactive: profileInactive },
  };
  return (
    <button className="nav-item" aria-label={mobile ? label : undefined} aria-current={active ? 'page' : undefined} onClick={() => useUi.getState().setTab(id)}>
      {mobile ? <img className="mobile-nav-icon" src={mobileIcons[id][active ? 'active' : 'inactive']} alt="" /> : <Icon filled={active} size={22} />}
      {!mobile && <span>{label}</span>}
    </button>
  );
}

export function Wordmark() {
  return <button className="wordmark" onClick={() => useUi.getState().setTab('home')}><Logo size={36} rounded={false} />sonara</button>;
}

export function Notifications() {
  const ru = useLang() === 'ru';
  return <button className="icon-button" aria-label={ru ? 'Уведомления' : 'Notifications'} onClick={() => useUi.getState().open({ type: 'notifications' })}><IconBell size={22} /></button>;
}

export function useAccountName() {
  return useAccount((s) => s.profile?.displayName);
}
