import { useRef, useState } from 'react';
import { photoDataUrl, videoDuration } from '../../account/image';
import { useAccount } from '../../account/store';
import { useLibrary } from '../../store/library';
import { FRAME_COUNT, LOOK_GRADIENTS, useLook } from '../../store/look';
import { clearBannerVideo, saveBannerVideo } from '../../store/bannerVideo';
import { useLang, useT } from '../i18n';
import { IconCamera, IconCheck, IconClose, IconPlay } from '../icons';
import { Avatar } from './Avatar';
import { DeveloperBadge, isDeveloper } from './DeveloperBadge';
import { Banner, BannerEditor, useBannerVideo } from './BannerMedia';
import { Sheet } from './controls';
import { toast } from './Toast';

const MAX_VIDEO_BYTES = 15 * 1024 * 1024;
const MAX_VIDEO_SECONDS = 20;

/** Appearance of the profile: banner (gradient, photo or video), page background and avatar frame. */
export function LookSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const ru = useLang() === 'ru';
  const [tab, setTab] = useState<'banner' | 'background' | 'frame'>('banner');
  const { banner, bannerKind, bannerImage, bannerPos, background, frame, set } = useLook();
  const profile = useAccount((s) => s.profile);
  const recent = useLibrary((s) => s.recent);
  const artwork = recent[0]?.artworkLarge ?? recent[0]?.artwork;
  const backdrop = typeof background === 'number' ? LOOK_GRADIENTS[background] : undefined;
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const video = useBannerVideo(bannerKind === 'video');
  const gradient = LOOK_GRADIENTS[banner % LOOK_GRADIENTS.length];

  const pickPhoto = async (f: File | undefined) => {
    if (!f) return;
    try {
      set({ bannerImage: await photoDataUrl(f), bannerKind: 'photo', bannerPos: { x: 50, y: 50, zoom: 1 } });
    } catch {
      toast(t('bannerPhotoError'));
    }
  };

  const pickVideo = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('video/') || f.size > MAX_VIDEO_BYTES) return toast(t('bannerVideoTooBig'));
    try {
      if ((await videoDuration(f)) > MAX_VIDEO_SECONDS) return toast(t('bannerVideoTooLong'));
      await saveBannerVideo(f);
      set({ bannerKind: 'video', bannerPos: { x: 50, y: 50, zoom: 1 } });
    } catch {
      toast(t('bannerVideoError'));
    }
  };

  const removeMedia = () => {
    void clearBannerVideo();
    set({ bannerKind: 'gradient', bannerImage: null, bannerPos: { x: 50, y: 50, zoom: 1 } });
  };

  return (
    <Sheet open onClose={onClose} title={t('appearance')}>
      <div className="profile-editor">
        <div className="profile-editor-preview">
          <Banner kind={bannerKind} photo={bannerImage} video={video} pos={bannerPos} gradient={gradient} className="profile-editor-banner" />
          <div className="profile-editor-identity">
            {backdrop ? <div className="profile-wash" style={{ backgroundImage: `linear-gradient(120deg, ${backdrop.from}, ${backdrop.to})` }} /> :
              artwork && <img className="profile-wash" src={artwork} alt="" />}
            <div className={`profile-frame frame-${frame}`}>
              <Avatar avatar={profile?.avatar} name={profile?.displayName || t('listener')} size={46} />
            </div>
            <div>
              <strong className="dev-name">
                <span>{profile?.displayName || t('listener')}</span>
                {isDeveloper(profile) && <DeveloperBadge size={15} />}
              </strong>
              {profile && <small>@{profile.username}</small>}
            </div>
          </div>
        </div>

        <div className="profile-editor-tabs" role="group" aria-label={t('appearance')}>
          {(['banner', 'background', 'frame'] as const).map((id) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>{t(id)}</button>
          ))}
        </div>

        {tab === 'banner' && <section className="profile-editor-section" aria-label={t('banner')}>
          <div className="profile-editor-media">
            <button className="btn tonal" onClick={() => photoInput.current?.click()}><IconCamera size={17} />{t('bannerPhoto')}</button>
            <button className="btn tonal" onClick={() => videoInput.current?.click()}><IconPlay size={16} />{t('bannerVideo')}</button>
            <input ref={photoInput} type="file" accept="image/*" hidden onChange={(e) => {
              void pickPhoto(e.target.files?.[0]);
              e.currentTarget.value = '';
            }} />
            <input ref={videoInput} type="file" accept="video/mp4,video/webm,video/quicktime" hidden onChange={(e) => {
              void pickVideo(e.target.files?.[0]);
              e.currentTarget.value = '';
            }} />
          </div>
          {bannerKind === 'gradient' ? (
            <div className="profile-editor-swatches">
              {LOOK_GRADIENTS.map((item, index) => (
                <button key={index} aria-label={`${t('banner')} ${index + 1}`} aria-pressed={banner === index}
                  style={{ background: `linear-gradient(125deg, ${item.from}, ${item.to})` }}
                  onClick={() => set({ banner: index })}>
                  {banner === index && <IconCheck size={18} />}
                </button>
              ))}
            </div>
          ) : <>
            <BannerEditor kind={bannerKind} photo={bannerImage} video={video} pos={bannerPos} gradient={gradient} onChange={(pos) => set({ bannerPos: pos })} />
            <button className="look-remove" onClick={removeMedia}><IconClose size={14} />{t('bannerRemove')}</button>
          </>}
        </section>}

        {tab === 'background' && <section className="profile-editor-section" aria-label={t('background')}>
          <button className="btn tonal" disabled={!artwork} aria-pressed={background === 'artwork'} onClick={() => set({ background: 'artwork' })}>
            {background === 'artwork' && <IconCheck size={17} />}
            {ru ? 'Обложка последнего трека' : 'Last played artwork'}
          </button>
          <div className="profile-editor-swatches">
            {LOOK_GRADIENTS.map((item, index) => (
              <button key={index} aria-label={`${t('background')} ${index + 1}`} aria-pressed={background === index}
                style={{ background: `linear-gradient(180deg, ${item.from}, ${item.to})` }}
                onClick={() => set({ background: index })}>
                {background === index && <IconCheck size={18} />}
              </button>
            ))}
          </div>
          {!artwork && <p className="look-hint">{t('backgroundNeedsTrack')}</p>}
        </section>}

        {tab === 'frame' && <section className="profile-editor-section profile-editor-frames" aria-label={t('frame')}>
          {Array.from({ length: FRAME_COUNT }, (_, index) => (
            <button key={index} aria-pressed={frame === index} onClick={() => set({ frame: index })}>
              <span className={`profile-frame frame-${index}`}><Avatar avatar={profile?.avatar} name={profile?.displayName} size={44} /></span>
              <span>{index === 0 ? t('frameNone') : `${t('frame')} ${index}`}</span>
            </button>
          ))}
        </section>}
      </div>
    </Sheet>
  );
}
