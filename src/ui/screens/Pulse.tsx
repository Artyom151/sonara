import { api } from '../../core';
import {
  detectRegion,
  GEO_REGIONS,
  getLocalRegionFallback,
  REGIONAL_ARTISTS,
  REGION_LABEL,
  type GeoRegion,
} from '../../player/geoArtists';
import { ArtistDirectory, type Portrait } from "../components/ArtistDirectory";
import { haptic } from "../haptics";
import { useEffect, useMemo, useState } from 'react';
import { useAccount } from '../../account/store';
import { chooseArtists, usePreferences, preference } from '../../player/preferences';
import { useLibrary } from '../../store/library';
import { useUi } from '../../store/ui';
import { useLang, useT } from '../i18n';
import { Avatar } from '../components/Avatar';
import { DeveloperBadge, isDeveloper } from '../components/DeveloperBadge';
import { Notifications, Wordmark } from '../components/Navigation';
import { IconChevronRight, IconDownload, IconGear, IconHeart, IconPerson, IconQueue, IconWaveform } from '../icons';
import { NavBar } from './Detail';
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
      <span>
        <span className="dev-name">
          <span>{user?.displayName || t('listener')}</span>
          {isDeveloper(user) && <DeveloperBadge size={18} />}
        </span>
        <small>{t('profile')}</small>
      </span><IconChevronRight size={17}/>
    </button>
    {entries.map(([Icon,label,click])=><button key={label} onClick={click}><Icon size={22}/><span>{label}</span><IconChevronRight size={16} className="pulse-menu-chevron"/></button>)}
  </div>;
}

export function useArtistPool(suggestions: Track[]){
  const likes=useLibrary(s=>s.likes);
  const recent=useLibrary(s=>s.recent);
  const selected=usePreferences(s=>s.artists);

  const seeds=usePreferences(s=>s.seeds);
  const tracks=[...seeds,...likes,...recent,...suggestions];
  const unique=new Map<string,typeof tracks[number]>();
  for(const track of tracks){
    const key=track.artist.trim().toLowerCase();
    if(!key) continue;
    const prev=unique.get(key);
    if(!prev||(!prev.artistPicture&&track.artistPicture)) unique.set(key,track);
  }
  return [...unique.values()].sort((a,b)=>preference(b,selected)-preference(a,selected));
}

const GEO_PORTRAITS_PREFIX = 'sonara.geo.portraits.v1.';
const GEO_PORTRAITS_TTL = 24 * 60 * 60 * 1000;

function readRegionalPortraits(region: GeoRegion): Portrait[] {
  try {
    const cached = JSON.parse(localStorage.getItem(GEO_PORTRAITS_PREFIX + region) ?? 'null');
    if (cached?.at && Date.now() - cached.at < GEO_PORTRAITS_TTL && Array.isArray(cached.items)) {
      return cached.items as Portrait[];
    }
  } catch { /* ignore */ }
  return [];
}

function saveRegionalPortraits(region: GeoRegion, items: Portrait[]) {
  try {
    localStorage.setItem(GEO_PORTRAITS_PREFIX + region, JSON.stringify({ at: Date.now(), items }));
  } catch { /* ignore */ }
}

export function ArtistPicker(){
  const ru=useLang()==='ru';
  const {data}=useHome();
  const [region,setRegion]=useState<GeoRegion>(()=>getLocalRegionFallback());
  const [manualRegion,setManualRegion]=useState(false);
  const [regionalPortraits,setRegionalPortraits]=useState<Portrait[]>(()=>readRegionalPortraits(getLocalRegionFallback()));
  const [query,setQuery]=useState('');
  const [added,setAdded]=useState<Track[]>([]);
  const [loadingName,setLoadingName]=useState<string|null>(null);
  const [error,setError]=useState('');
  const pool=useArtistPool([...added,...(data?.picks??[]),...(data?.deezer??[]),...(data?.youtube??[])]);
  const [picked,setPicked]=useState(usePreferences.getState().artists);
  const back=useUi(s=>s.back);

  // Automatically refine the detected country via anonymous IP lookup unless user picked one manually.
  useEffect(()=>{
    if(manualRegion)return;
    let alive=true;
    void detectRegion().then((code)=>{
      if(alive)setRegion(code);
    });
    return ()=>{alive=false};
  },[manualRegion]);

  // Populate regional artist portraits (cached per region for 24h) so RU shows Russian rappers, etc.
  useEffect(()=>{
    const names=REGIONAL_ARTISTS[region]??REGIONAL_ARTISTS.GLOBAL;
    const cached=readRegionalPortraits(region);
    if(cached.length){
      setRegionalPortraits(cached);
      if(cached.every(p=>p.picture))return;
    }else{
      setRegionalPortraits(names.map(name=>({source:'soundcloud',name})));
    }
    let alive=true;
    const map=new Map<string,Portrait>();
    for(const item of cached)map.set(item.name.toLowerCase(),item);
    for(const name of names){
      if(!map.has(name.toLowerCase()))map.set(name.toLowerCase(),{source:'soundcloud',name});
    }
    (async()=>{
      for(let i=0;i<names.length&&alive;i+=4){
        const batch=names.slice(i,i+4);
        await Promise.all(batch.map(async(name)=>{
          const existing=map.get(name.toLowerCase());
          if(existing?.picture)return;
          const res=await api.artistDirectory(name,0,{sources:{deezer:true,soundcloud:true,youtube:false}}).catch(()=>({artists:[],more:false}));
          const exact=res.artists.find(a=>a.name.trim().toLowerCase()===name.toLowerCase())??res.artists[0];
          if(exact?.picture){
            map.set(name.toLowerCase(),{...exact,name});
          }
        }));
        if(!alive)break;
        const snapshot=names.map(n=>map.get(n.toLowerCase())!).filter(Boolean);
        setRegionalPortraits(snapshot);
        saveRegionalPortraits(region,snapshot);
      }
    })();
    return ()=>{alive=false};
  },[region]);

  const local=useMemo(()=>{
    const q=query.trim().toLowerCase();
    const list=[
      ...regionalPortraits,
      ...pool.map(t=>({source:t.source,id:t.artistId,name:t.artist,picture:t.artistPicture||t.artwork})),
    ];
    const map=new Map<string,Portrait>();
    for(const item of list){
      const key=item.name.trim().toLowerCase();
      if(!key)continue;
      if(q&&!key.includes(q))continue;
      const prev=map.get(key);
      if(!prev||(!prev.picture&&item.picture))map.set(key,item);
    }
    return [...map.values()];
  },[regionalPortraits,pool,query]);

  async function select(artist: Portrait){
    if(loadingName)return;
    setError('');
    if(picked.some(name=>name.toLowerCase()===artist.name.toLowerCase())){
      haptic('selection');
      setPicked(old=>old.filter(name=>name.toLowerCase()!==artist.name.toLowerCase()));
      return;
    }
    const existing=pool.find(t=>t.artist.toLowerCase()===artist.name.toLowerCase());
    if(!existing){
      setLoadingName(artist.name);
      try{
        let topTrack: Track | undefined;
        let pic = artist.picture;
        const page=await api.artist(artist).catch(()=>null);
        if(page?.top?.length){
          topTrack=page.top[0];
          pic = pic ?? page.picture;
        }else{
          const found=await api.search(artist.name, artist.source).catch(()=>null);
          topTrack=found?.tracks?.[0];
        }
        if(topTrack){
          setAdded(old=>[...old,{...topTrack,artist:artist.name,artistId:artist.id??topTrack.artistId,artistPicture:pic||topTrack.artistPicture||topTrack.artwork}]);
        }else{
          setError(ru?'Не удалось получить треки артиста. Попробуй ещё раз.':'Could not load artist tracks. Try again.');
          haptic('error');
          return;
        }
      }finally{setLoadingName(null)}
    }
    haptic('selection');
    setPicked(old=>[...old,artist.name]);
  }

  return <div className="screen sonara-page pulse-picker">
    <NavBar title={ru?'Мои артисты':'My artists'}/>
    <h1>{ru?'Кого слушаешь?':'Who do you listen to?'}</h1>
    <p>{ru?`Подборка под регион: ${REGION_LABEL(region,true)}. Выбери любимых — мы подстроим «Для вас» и Волну`:`Picks for ${REGION_LABEL(region,false)}. Choose favorites to tailor For you and Wave`}</p>
    <div className="geo-chips" role="group" aria-label={ru?'Регион артистов':'Artist region'}>
      {GEO_REGIONS.map(r=>(
        <button
          key={r.code}
          type="button"
          className="filter-chip"
          data-haptic="custom"
          aria-pressed={region===r.code}
          onClick={()=>{
            haptic('selection');
            setManualRegion(true);
            setRegion(r.code);
          }}
        >
          {ru?r.ru:r.en}
        </button>
      ))}
    </div>
    <input className="catalog-field" type="search" aria-label={ru?'Поиск артистов':'Search artists'} placeholder={ru?'Поиск артистов':'Search artists'} value={query} onChange={event=>setQuery(event.target.value)}/>
    {error&&<p className="page-state" role="alert">{error}</p>}
    <ArtistDirectory key={`${region}:${query.trim()}`} query={query.trim()} local={local} remote={Boolean(query.trim())} selected={picked} select={select} loadingName={loadingName}/>
    <button
      disabled={!!loadingName}
      className="pulse-save"
      onClick={()=>{
        chooseArtists(picked,pool);
        try{
          localStorage.setItem('sonara.onboarding.done','1');
          localStorage.removeItem('sonara.onboarding.pending');
        }catch{/* ignore */}
        haptic('success');
        back();
      }}
    >
      {ru?'Продолжить':'Continue'} · {picked.length}
    </button>
  </div>
}
