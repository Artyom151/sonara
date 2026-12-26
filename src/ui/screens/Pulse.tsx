import { api } from '../../core';
import { useEffect, useState } from 'react';
import { useAccount } from '../../account/store';
import { chooseArtists, usePreferences, preference } from '../../player/preferences';
import { useLibrary } from '../../store/library';
import { useUi } from '../../store/ui';
import { useLang, useT } from '../i18n';
import { Avatar } from '../components/Avatar';
import { Art } from '../components/controls';
import { Notifications, Wordmark } from '../components/Navigation';
import { IconCheck, IconChevronRight, IconDownload, IconGear, IconHeart, IconPerson, IconQueue, IconWaveform } from '../icons';
import { useHome } from './Home';
import type { Track } from '../../core/types';

export function PulseHeader() {
  const account = useAccount(s=>s.profile);
  const t = useT();
  return <header className="pulse-head">
    <button aria-label={t('profile')} onClick={()=>useUi.getState().push({name:'account'})}><Avatar avatar={account?.avatar} name={account?.displayName || t('listener')} size={38}/></button>
    <Wordmark/><Notifications/>
  </header>;
}

export function Menu() {
  const t = useT();
  const ru = useLang()==='ru';
  const user = useAccount(s=>s.profile);
  const {push,open} = useUi.getState();
  const entries = [
    [IconHeart,t('likedSongs'),()=>push({name:'liked'})],
    [IconDownload,t('downloads'),()=>push({name:'downloads'})],
    [IconPerson,ru?'Мои артисты':'My artists',()=>push({name:'preferences'})],
    [IconQueue,t('queue'),()=>open({type:'queue'})],
    [IconWaveform,t('equalizer'),()=>open({type:'equalizer'})],
    [IconGear,t('settings'),()=>push({name:'settings'})],
  ] as const;
  return <div className="screen sonara-page pulse-menu"><PulseHeader/><h1>{ru?'Меню':'Menu'}</h1>
    <button className="pulse-user" onClick={()=>push({name:'account'})}>
      <Avatar avatar={user?.avatar} name={user?.displayName || t('listener')} size={60}/>
      <span>{user?.displayName || t('listener')}<small>{t('profile')}</small></span><IconChevronRight size={17}/>
    </button>
    {entries.map(([Icon,label,click])=><button key={label} onClick={click}><Icon size={22}/>{label}</button>)}
  </div>;
}

export function useArtistPool(suggestions: Track[]){
  const likes=useLibrary(s=>s.likes);
  const recent=useLibrary(s=>s.recent);
  const selected=usePreferences(s=>s.artists);

  const seeds=usePreferences(s=>s.seeds);
  const tracks=[...seeds,...likes,...recent,...suggestions];
  const unique=new Map<string,typeof tracks[number]>();
  for(const track of tracks) if(!unique.has(track.artist)) unique.set(track.artist,track);
  return [...unique.values()].sort((a,b)=>preference(b,selected)-preference(a,selected));
}

export function ArtistPicker(){
  const ru=useLang()==='ru';
  const {data}=useHome();
  const [query,setQuery]=useState('');
  const [results,setResults]=useState<Track[]>([]);
  useEffect(()=>{
    const term = query.trim();
    if (!term) return;
    let active = true;
    const timer = setTimeout(()=>{
      api.search(term,'all').then(result=>{
        if(active) setResults(old=>[...result.tracks,...old].slice(0,200));
      }).catch(()=>{});
    },350);
    return ()=>{active=false;clearTimeout(timer)};
  },[query]);
  const pool=useArtistPool([...results,...(data?.picks??[]),...(data?.deezer??[]),...(data?.youtube??[])]);
  const [picked,setPicked]=useState(usePreferences.getState().artists);
  const back=useUi(s=>s.back);
  const matches = pool.map(t=>t.artist).filter(name=>name.toLowerCase().includes(query.trim().toLowerCase()));
  const names=[...new Set([...matches.slice(0,36),...(query.trim()?[]:picked)])];
  return <div className="screen sonara-page pulse-picker">
    <button onClick={()=>back()}>{ru?'Назад':'Back'}</button>
    <h1>{ru?'Кого слушаешь?':'Who do you listen to?'}</h1>
    <p>{ru?'Выбери любимых артистов':'Pick your favorite artists'}</p>
    <input className="catalog-field" type="search" aria-label={ru?'Поиск артистов':'Search artists'} placeholder={ru?'Поиск артистов':'Search artists'} value={query} onChange={event=>setQuery(event.target.value)}/>
    {!names.length && !query && <p>{ru?'Добавь треки в избранное, чтобы выбрать артистов':'Like tracks to choose artists'}</p>}
    <div>{names.map(name=>{
      const track=pool.find(t=>t.artist===name);
      const on=picked.includes(name);
      return <button key={name} aria-pressed={on} onClick={()=>setPicked(on?picked.filter(x=>x!==name):[...picked,name])}>
        <Art src={track?.artwork} seed={name}/>{on&&<i><IconCheck size={16}/></i>}{name}
      </button>;
    })}</div>
    <button className="pulse-save" onClick={()=>{chooseArtists(picked,pool);back()}}>{ru?'Продолжить':'Continue'} · {picked.length}</button>
  </div>
}
