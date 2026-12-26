import { trayAvailable } from '../../platform/tray';
import { EqPanel } from '../components/EqPanel';
import { updatesSupported, useUpdates } from '../../platform/updates';
import { autoPickBypass, bypassAutoSupported, BYPASS_HOSTS, bypassSupported, type BypassPreset, type BypassService, type BypassServiceConfig } from '../../platform/dpi';
import { SOURCE_ORDER, SOURCES } from '../sources';
import { useEffect, useState } from 'react';
import { isTauri, platformName } from '../../platform';
import { useLibrary } from '../../store/library';
import { clampUiScale, useSettings } from '../../store/settings';
import { useUi } from '../../store/ui';
import { Logo } from '../components/Brand';
import { Select, Toggle } from '../components/controls';
import { haptic } from '../haptics';
import { toast } from '../components/Toast';
import { openExternal } from '../components/actions';
import { useLang, useT } from '../i18n';
import { IconChevronLeft, IconChevronRight, IconDiscord, IconMusic, IconQuote, IconShield } from '../icons';
import { useAccount } from '../../account/store';
import { pull, useCloud } from '../../account/cloud';
import { Avatar } from '../components/Avatar';
import { UserTags } from '../components/TagBadge';
import { isAdminProfile } from '../../account/tags';
import { useDesktop } from '../useMedia';

const REGIONS = ['US', 'GB', 'DE', 'FR', 'RU', 'UA', 'KZ', 'BR', 'JP', 'KR', 'IN', 'TR', 'PL', 'ES', 'IT', 'CA', 'AU'];

function Cell({ icon, color, label, hint, children, noicon }: { icon?: React.ReactNode; color?: string; label: string; hint?: string; children?: React.ReactNode; noicon?: boolean }) {
  return (
    <div className={`cell ${noicon ? 'noicon' : ''}`}>
      {icon && (
        <span className="cell-icon" style={{ background: color }}>
          {icon}
        </span>
      )}
      <span className="cell-label">
        {label}
        {hint && <small>{hint}</small>}
      </span>
      {children}
    </div>
  );
}

/** Built-in DPI bypass (platform/dpi.ts, src-tauri/src/dpi.rs). */
function BypassSettings() {
  const t = useT();
  const s = useSettings();
  const b = s.bypass;
  const [picking, setPicking] = useState<BypassService | null>(null);
  const autoPick = (k: BypassService) => {
    setPicking(k);
    autoPickBypass(k)
      .then((r) => toast(r ? `${SOURCES[k].name}: ${r.strategy || t('bypassOff')} · ${(r.ms / 1000).toFixed(1)} s` : `${SOURCES[k].name}: ${t('bypassAutoNone')}`))
      .catch((e) => toast(String((e as Error).message ?? e)))
      .finally(() => setPicking(null));
  };
  const setService = (k: BypassService, patch: Partial<BypassServiceConfig>) =>
    s.set({ bypass: { ...b, services: { ...b.services, [k]: { ...b.services[k], ...patch } } } });
  const presets: { value: BypassPreset; label: string }[] = [
    { value: 'off', label: t('bypassOff') },
    { value: 'tlsrec', label: 'TLS record' },
    { value: 'split', label: 'Split' },
    { value: 'disorder', label: 'Disorder' },
    { value: 'strong', label: t('bypassStrong') },
    { value: 'custom', label: t('bypassCustom') },
  ];
  return (
    <>
      <div className="group-label">{t('bypass')}</div>
      <div className="group">
        <Cell icon={<IconShield size={18} />} color="#30d158" label={t('bypassEnable')}>
          <Toggle checked={b.enabled} onChange={(v) => s.set({ bypass: { ...b, enabled: v } })} />
        </Cell>
        {b.enabled &&
          (Object.keys(BYPASS_HOSTS) as BypassService[]).map((k) => {
            const { name, Icon, color, fg } = SOURCES[k];
            const c = b.services[k];
            return (
              <div key={k}>
                <Cell icon={<Icon size={18} style={fg ? { color: fg } : undefined} />} color={color} label={name}>
                  <Select value={c.preset} options={presets} onChange={(v) => setService(k, { preset: v })} />
                </Cell>
                {bypassAutoSupported && (
                  <button className="cell noicon" onClick={() => autoPick(k)} disabled={picking !== null}>
                    {picking === k ? t('bypassAutoRunning') : t('bypassAuto')}
                  </button>
                )}
                {c.preset === 'custom' && (
                  <Cell noicon label={t('bypassStrategy')}>
                    <input className="cell-input mono" placeholder="tlsrec=sni+1,split=sni+3,disorder" value={c.custom} onChange={(e) => setService(k, { custom: e.target.value })} />
                  </Cell>
                )}
              </div>
            );
          })}
      </div>
      <div className="group-foot">{t('bypassHint')}</div>
    </>
  );
}

/** "Close to tray": only offered when the system has a tray (Linux needs an appindicator library). */
function TrayCell() {
  const t = useT();
  const s = useSettings();
  const [ok, setOk] = useState(false);
  useEffect(() => void trayAvailable().then(setOk), []);
  if (!ok) return null;
  return (
    <Cell noicon label={t('closeToTray')} hint={t('closeToTrayHint')}>
      <Toggle checked={s.closeToTray} onChange={(v) => s.set({ closeToTray: v })} />
    </Cell>
  );
}

/** Check for updates by hand; a newer release gets a Download row. */
function UpdateCells() {
  const t = useT();
  const u = useUpdates();
  const status = (() => {
    switch (u.status) {
      case 'checking':
        return t('checkingUpdates');
      case 'available':
        return `${t('updateAvailable')} · ${u.info?.version}`;
      case 'latest':
        return t('upToDate');
      case 'error':
        return t('updateError');
      default:
        return '';
    }
  })();
  return (
    <>
      <button className="cell noicon" onClick={() => void u.check(true)} disabled={u.status === 'checking'}>
        <span className="cell-label">
          {t('checkUpdates')}
          {status && <small>{status}</small>}
        </span>
        {u.status === 'checking' ? <span className="spinner" style={{ width: 16, height: 16 }} /> : <IconChevronRight size={16} style={{ opacity: 0.4 }} />}
      </button>
      {u.status === 'available' && u.info && (
        <button className="cell noicon" onClick={() => void openExternal(u.info!.downloadUrl)}>
          <span className="cell-label" style={{ color: 'var(--accent)' }}>
            {t('updateDownload')} {u.info.version}
          </span>
        </button>
      )}
    </>
  );
}

function AppearanceSettings() {
  const t = useT();
  const ru = useLang() === 'ru';
  const desktop = useDesktop();
  const s = useSettings();
  const scale = clampUiScale(s.uiScale);
  const themes = [['system', t('themeSystem')], ['light', t('themeLight')], ['dark', t('themeDark')]] as const;
  const scalePresets: [number, 'small' | 'medium' | 'large', string][] = [
    [0.85, 'small', t('uiScaleSmall')],
    [1, 'medium', t('uiScaleMedium')],
    [1.2, 'large', t('uiScaleLarge')],
  ];
  const activeScale = scalePresets.reduce((best, cur) =>
    Math.abs(cur[0] - scale) < Math.abs(best[0] - scale) ? cur : best,
  )[1];
  return (
    <section id="settings-appearance" className="appearance-panel">
      <h2>{t('appearance')}</h2>
      <h3 id="appearance-theme">{t('theme')}</h3>
      <div className="appearance-themes" role="group" aria-labelledby="appearance-theme">
        {themes.map(([mode, label]) => (
          <button key={mode} className="appearance-theme" aria-pressed={s.theme === mode} onClick={() => s.set({ theme: mode })}>
            <span className={`appearance-sample theme-${mode}`} aria-hidden="true"><i /><i /><i /><b /></span>
            <span>{label}</span>
          </button>
        ))}
      </div>
      <h3 id="appearance-scale">{t('uiScale')}</h3>
      <div className="appearance-themes appearance-scales" role="group" aria-labelledby="appearance-scale">
        {scalePresets.map(([value, key, label]) => (
          <button
            key={key}
            type="button"
            className="appearance-theme"
            data-haptic="custom"
            aria-pressed={activeScale === key}
            onClick={() => {
              haptic('snap');
              s.set({ uiScale: value });
            }}
          >
            <span className={`appearance-sample scale-sample scale-${key}`} aria-hidden="true">
              <i /><i /><b />
            </span>
            <span>{label}</span>
          </button>
        ))}
      </div>
      <h3>{ru ? 'Интерфейс' : 'Interface'}</h3>
      <div className="group appearance-options">
        <Cell noicon label={t('islandPlayer')} hint={t(desktop ? 'islandPlayerHintDesk' : 'islandPlayerHint')}>
          <Toggle checked={s.islandPlayer} onChange={(v) => s.set({ islandPlayer: v })} />
        </Cell>
        <Cell noicon label={t('newYearMode')} hint={t('newYearModeHint')}>
          <Toggle checked={s.newYearMode} onChange={(v) => s.set({ newYearMode: v })} />
        </Cell>
      </div>
      <h3>{ru ? 'Анимация и язык' : 'Motion and language'}</h3>
      <div className="group appearance-options">
        <Cell noicon label={t('reduceMotion')}><Toggle checked={s.reduceMotion} onChange={(v) => s.set({ reduceMotion: v })} /></Cell>
        <Cell noicon label={t('splash')}><Toggle checked={s.showSplash} onChange={(v) => s.set({ showSplash: v })} /></Cell>
        <Cell noicon label={t('language')}>
          <Select value={s.lang} options={[{ value: 'auto', label: t('auto') }, { value: 'ru', label: 'Русский' }, { value: 'en', label: 'English' }]} onChange={(v) => s.set({ lang: v })} />
        </Cell>
      </div>
    </section>
  );
}

export function Settings({ section }: {section?: 'playback' | 'appearance' | 'equalizer'}) {
  useEffect(() => {
    if (section) document.getElementById('settings-'+section)?.scrollIntoView();
  }, [section]);
  const t = useT();
  const ru = useLang() === 'ru';
  const s = useSettings();
  const pop = useUi((x) => x.pop);
  const open = useUi((x) => x.open);
  const account = useAccount();
  const cloud = useCloud();
  return (
    <div className="screen settings">
      <div className="nav-bar">
        <button className="glass glass-icon glass-press" onClick={pop} aria-label="Back">
          <IconChevronLeft size={20} />
        </button>
        <div className="title">{t('settings')}</div>
        <div style={{ width: 44 }} />
      </div>

      <AppearanceSettings />

      <div className="group-label">{t('sources')}</div>
      <div className="group">
        {SOURCE_ORDER.map((src) => {
          const { name, Icon, color, fg } = SOURCES[src];
          return (
            <Cell key={src} icon={<Icon size={18} style={fg ? { color: fg } : undefined} />} color={color} label={name}>
              <Toggle checked={s.sources[src] ?? true} onChange={(v) => s.set({ sources: { ...s.sources, [src]: v } })} />
            </Cell>
          );
        })}
        <Cell noicon label={t('region')}>
          <Select value={s.region} options={REGIONS.map((r) => ({ value: r, label: r }))} onChange={(v) => s.set({ region: v })} />
        </Cell>
      </div>
      <div className="group-foot">{t('youtubeKeyHint')}</div>

      <div id="settings-equalizer"><EqPanel /></div>

      {bypassSupported && <BypassSettings />}

      <div id="settings-playback" className="group-label">{t('playback')}</div>
      <div className="group">
        <Cell icon={<IconMusic size={17} />} color="#0a84ff" label={t('autoplay')}>
          <Toggle checked={s.autoplay} onChange={(v) => s.set({ autoplay: v })} />
        </Cell>
        <Cell icon={<IconMusic size={17} />} color="#ff9f0a" label={t('normalize')}>
          <Toggle checked={s.normalize} onChange={(v) => s.set({ normalize: v })} />
        </Cell>
         <Cell icon={<IconMusic size={17} />} color="#5e5ce6" label={t('skipUnavailable')}>
          <Toggle checked={s.skipUnavailable} onChange={(v) => s.set({ skipUnavailable: v })} />
        </Cell>
        <Cell icon={<IconQuote size={17} />} color="#ff9f0a" label={t('lyricsLine')}>
          <Toggle checked={s.showLyricsLine} onChange={(v) => s.set({ showLyricsLine: v })} />
        </Cell>
      </div>

      {isTauri && (
        <>
          <div className="group-label">Discord</div>
          <div className="group">
            <TrayCell />
            <Cell icon={<IconDiscord size={18} />} color="#5865F2" label={t('discordStatus')}>
              <Toggle checked={s.discordEnabled} onChange={(v) => s.set({ discordEnabled: v })} />
            </Cell>
          </div>
          <div className="group-foot">{t('discordHint')}</div>
        </>
      )}

      <div className="group-label">{t('account')}</div>
      <div className="group">
        {account.profile ? (
          <>
            <div className="cell" style={{ gap: 12 }}>
              <Avatar avatar={account.profile.avatar} name={account.profile.displayName} size={40} />
              <span className="cell-label">
                <span className="dev-name">
                  <span>{account.profile.displayName}</span>
                  <UserTags user={account.profile} size={15} />
                </span>
                <small>
                  @{account.profile.username} · {account.mode === 'supabase' ? t('modeCloud') : t('modeLocal')}
                </small>
              </span>
              <button className="btn tonal small" onClick={() => open({ type: 'editProfile' })}>
                <span>{t('edit')}</span>
              </button>
            </div>
            {isAdminProfile(account.profile) && (
              <button className="cell noicon" onClick={() => open({ type: 'tagsAdmin' })}>
                <span className="cell-label">
                  {ru ? 'Теги пользователей' : 'User tags'}
                  <small>{ru ? 'Выдавать и убирать теги у любого аккаунта' : 'Assign and remove tags for any account'}</small>
                </span>
                <IconChevronRight size={16} style={{ opacity: 0.4 }} />
              </button>
            )}
            {account.profile.email && !account.profile.email.endsWith('.local') && (
              <div className="cell noicon">
                <span className="cell-label">{t('email')}</span>
                <span className="cell-value">{account.profile.email}</span>
              </div>
            )}
            <button className="cell noicon" onClick={() => pull()} disabled={cloud.status === 'syncing'}>
              <span className="cell-label">
                {t('syncNow')}
                <small>
                  {cloud.status === 'syncing'
                    ? t('syncing')
                    : cloud.status === 'not_setup'
                      ? t('syncNotSetup')
                      : cloud.status === 'error'
                        ? t('syncError')
                        : cloud.lastSync
                          ? `${t('syncOk')} · ${new Date(cloud.lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                          : t('syncHint')}
                </small>
              </span>
              {cloud.status === 'syncing' ? <span className="spinner" style={{ width: 16, height: 16 }} /> : null}
            </button>
            <button className="cell destructive" onClick={() => account.signOut()}>
              {t('signOut')}
            </button>
          </>
        ) : (
          <button className="cell noicon" onClick={() => open({ type: 'auth' })}>
            <span className="cell-label">{t('signIn')}</span>
            <IconChevronRight size={16} style={{ opacity: 0.4 }} />
          </button>
        )}
      </div>
      <div className="group-foot">
        {account.profile ? (account.mode === 'supabase' ? t('syncHint') : t('syncLocal')) : account.cloudAvailable ? t('cloudNote') : t('localNote')}
      </div>

      <div className="group-label">{t('storage')}</div>
      <div className="group">
        <button
          className="cell destructive"
          onClick={() =>
            open({
              type: 'confirm',
              title: t('clearCache'),
              action: t('delete'),
              destructive: true,
              onConfirm: () => useLibrary.setState({ likes: [], dislikes: [], playlists: [], savedPlaylists: [], recent: [], recentSearches: [] }),
            })
          }
        >
          {t('clearCache')}
        </button>
      </div>

      <div className="group-label">{t('about')}</div>
      <div className="group">
        <button className="cell noicon" onClick={() => open({ type: 'support' })}>
          <span className="cell-label">
            {t('supportAuthor')}
            <small>{t('supportHint')}</small>
          </span>
        </button>
        <div className="cell" style={{ gap: 14 }}>
          <Logo size={44} />
          <span className="cell-label">
            <b>Sonara</b>
            <small>
              {t('version')} {__APP_VERSION__} · {platformName}
            </small>
          </span>
        </div>
        {updatesSupported && <UpdateCells />}
      </div>
      <div className="group-foot">Lyrics: LRCLIB · Icons: Framework7 Icons (MIT)</div>
    </div>
  );
}
