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
  const ru=useLang()==='ru';
  const label = id==='profile' ? (ru?'Меню':'Menu') : id === 'likes' ? library : t(id);
  return (
    <button className="nav-item" aria-label={mobile ? label : undefined} aria-current={active ? 'page' : undefined} onClick={() => useUi.getState().setTab(id)}>
      {id==='profile'?<svg width="23" height="23" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 6h18M3 12h18M3 18h12"/></svg>:<Icon filled={active} size={24}/>}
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
