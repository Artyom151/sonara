import { useEffect, useState } from 'react';
import { useSurvey, WISHLIST_TAGS, type SurveySource } from '../../account/survey';
import {
  detectRegion,
  GEO_REGIONS,
  getLocalRegionFallback,
  type GeoRegion,
} from '../../player/geoArtists';
import { haptic } from '../haptics';
import { useLang } from '../i18n';
import { IconCheck, IconSparkles } from '../icons';
import { toast } from './Toast';

const SOURCE_LABELS: { id: SurveySource; label: string }[] = [
  { id: 'soundcloud', label: 'SoundCloud' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'deezer', label: 'Deezer' },
  { id: 'yandex', label: 'Яндекс Музыка' },
];

export function SurveyPanel() {
  const ru = useLang() === 'ru';
  const entry = useSurvey((s) => s.entry);
  const submit = useSurvey((s) => s.submit);
  const [region, setRegion] = useState<GeoRegion>(() => entry?.region ?? getLocalRegionFallback());
  const [source, setSource] = useState<SurveySource>(() => entry?.favoriteSource ?? 'soundcloud');
  const [tags, setTags] = useState<string[]>(() => entry?.wishlistTags ?? []);
  const [wish, setWish] = useState<string>(() => entry?.wishlistText ?? '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (entry?.region) return;
    let alive = true;
    void detectRegion().then((code) => {
      if (alive) setRegion(code);
    });
    return () => {
      alive = false;
    };
  }, [entry?.region]);

  const toggleTag = (id: string) => {
    haptic('selection');
    setTags((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]));
  };

  const onSave = async () => {
    setBusy(true);
    try {
      const result = await submit({
        region,
        favoriteSource: source,
        wishlistTags: tags,
        wishlistText: wish,
      });
      haptic('success');
      toast(
        result.synced
          ? (ru ? 'Спасибо! Ответ сохранён' : 'Thanks! Response saved')
          : (ru ? 'Ответ сохранён локально' : 'Response saved locally'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="survey-panel">
      <div className="survey-card">
        <div className="survey-head">
          <span className="survey-badge-icon"><IconSparkles size={18} /></span>
          <div>
            <h3>{ru ? 'Помоги улучшить Sonara' : 'Help improve Sonara'}</h3>
            <p>{ru ? 'Короткий опрос и пожелания — займёт 10 секунд' : 'Quick survey and wishlist — takes 10 seconds'}</p>
          </div>
          {entry && (
            <span className="survey-done" title={ru ? 'Ответ отправлен' : 'Answered'}>
              <IconCheck size={14} />
            </span>
          )}
        </div>

        <div className="survey-section">
          <label>{ru ? 'Откуда вы слушаете?' : 'Where are you listening from?'}</label>
          <div className="survey-chips">
            {GEO_REGIONS.map((r) => (
              <button
                key={r.code}
                type="button"
                className="filter-chip"
                data-haptic="custom"
                aria-pressed={region === r.code}
                onClick={() => {
                  haptic('selection');
                  setRegion(r.code);
                }}
              >
                {ru ? r.ru : r.en}
              </button>
            ))}
          </div>
        </div>

        <div className="survey-section">
          <label>{ru ? 'Какой источник треков вам ближе?' : 'Which music source do you prefer?'}</label>
          <div className="survey-chips">
            {SOURCE_LABELS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="filter-chip"
                data-haptic="custom"
                aria-pressed={source === item.id}
                onClick={() => {
                  haptic('selection');
                  setSource(item.id);
                }}
              >
                {item.id === 'yandex' && !ru ? 'Yandex Music' : item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="survey-section">
          <label>{ru ? 'Что ещё добавить в Sonara?' : 'What should we add next?'}</label>
          <div className="survey-chips">
            {WISHLIST_TAGS.map((tag) => (
              <button
                key={tag.id}
                type="button"
                className="filter-chip"
                data-haptic="custom"
                aria-pressed={tags.includes(tag.id)}
                onClick={() => toggleTag(tag.id)}
              >
                {ru ? tag.ru : tag.en}
              </button>
            ))}
          </div>
          <textarea
            className="profile-bio-input survey-textarea"
            rows={3}
            maxLength={500}
            value={wish}
            onChange={(e) => setWish(e.target.value)}
            placeholder={ru ? 'Напиши своё пожелание или идею...' : 'Share a wish or feature idea...'}
          />
        </div>

        <button type="button" className="btn primary survey-submit" disabled={busy} onClick={() => void onSave()}>
          {busy ? <span className="spinner dark" /> : <span>{entry ? (ru ? 'Обновить ответ' : 'Update response') : (ru ? 'Отправить ответ' : 'Submit response')}</span>}
        </button>
      </div>
    </div>
  );
}
