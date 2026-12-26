import { useEffect, useState } from 'react';
import {
  SURVEY_FEATURES,
  SURVEY_SOURCES,
  useSurvey,
  type SurveySource,
} from '../../account/survey';
import {
  detectRegion,
  GEO_REGIONS,
  getLocalRegionFallback,
  type GeoRegion,
} from '../../player/geoArtists';
import { haptic } from '../haptics';
import { useLang } from '../i18n';
import { IconCheck, IconPencil, IconPlus, IconSparkles, IconTrash } from '../icons';
import { toast } from './Toast';

type WishKind = 'add' | 'remove' | 'change';

const TABS: { id: WishKind; ru: string; en: string; Icon: typeof IconPlus }[] = [
  { id: 'add', ru: 'Добавить', en: 'Add', Icon: IconPlus },
  { id: 'remove', ru: 'Убрать', en: 'Remove', Icon: IconTrash },
  { id: 'change', ru: 'Изменить', en: 'Change', Icon: IconPencil },
];

const COPY: Record<WishKind, { titleRu: string; titleEn: string; hintRu: string; hintEn: string; placeholderRu: string; placeholderEn: string }> = {
  add: {
    titleRu: 'Что хотите добавить?',
    titleEn: 'What would you like to add?',
    hintRu: 'Опишите новую функцию или улучшение — можно несколько идей через запятую.',
    hintEn: 'Describe a new feature or improvement — you can list several ideas.',
    placeholderRu: 'Например: виджет на главный экран, караоке-режим, поддержка подкастов...',
    placeholderEn: 'For example: home screen widget, karaoke mode, podcast support...',
  },
  remove: {
    titleRu: 'Что хотите убрать?',
    titleEn: 'What would you like to remove?',
    hintRu: 'Отметьте существующие функции, которые мешают или не нужны, и при желании объясните почему.',
    hintEn: 'Select existing features you do not need, and explain why if you like.',
    placeholderRu: 'Почему это стоит убрать? (необязательно)',
    placeholderEn: 'Why should it be removed? (optional)',
  },
  change: {
    titleRu: 'Что хотите изменить?',
    titleEn: 'What would you like to change?',
    hintRu: 'Отметьте функции, которые хотите изменить, и напишите, как они должны работать.',
    hintEn: 'Select features you want to change and describe how they should work.',
    placeholderRu: 'Что именно изменить и как? (необязательно)',
    placeholderEn: 'What exactly should change, and how? (optional)',
  },
};

export function SurveyPanel() {
  const ru = useLang() === 'ru';
  const entry = useSurvey((s) => s.entry);
  const submit = useSurvey((s) => s.submit);
  const [region, setRegion] = useState<GeoRegion>(() => entry?.region ?? getLocalRegionFallback());
  const [source, setSource] = useState<SurveySource>(() => entry?.favoriteSource ?? 'soundcloud');
  const [tab, setTab] = useState<WishKind>(() => {
    if (!entry) return 'add';
    if (entry.addText.trim()) return 'add';
    if (entry.removeFeatures.length || entry.removeText.trim()) return 'remove';
    return 'change';
  });
  const [addText, setAddText] = useState(() => entry?.addText ?? '');
  const [removeFeatures, setRemoveFeatures] = useState<string[]>(() => entry?.removeFeatures ?? []);
  const [removeText, setRemoveText] = useState(() => entry?.removeText ?? '');
  const [changeFeatures, setChangeFeatures] = useState<string[]>(() => entry?.changeFeatures ?? []);
  const [changeText, setChangeText] = useState(() => entry?.changeText ?? '');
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

  const list = tab === 'remove' ? removeFeatures : changeFeatures;
  const setList = tab === 'remove' ? setRemoveFeatures : setChangeFeatures;
  const text = tab === 'add' ? addText : tab === 'remove' ? removeText : changeText;
  const setText = tab === 'add' ? setAddText : tab === 'remove' ? setRemoveText : setChangeText;

  const counts: Record<WishKind, number> = {
    add: addText.trim() ? 1 : 0,
    remove: removeFeatures.length + (removeText.trim() ? 1 : 0),
    change: changeFeatures.length + (changeText.trim() ? 1 : 0),
  };
  const hasContent = counts.add + counts.remove + counts.change > 0;

  const toggleFeature = (id: string) => {
    haptic('selection');
    setList((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]));
  };

  const onSave = async () => {
    if (!hasContent) {
      toast(ru ? 'Напишите или отметьте хотя бы одно пожелание' : 'Add or select at least one wish');
      return;
    }
    setBusy(true);
    try {
      const result = await submit({
        region,
        favoriteSource: source,
        addText,
        removeFeatures,
        removeText,
        changeFeatures,
        changeText,
      });
      haptic('success');
      toast(
        result.synced
          ? (ru ? 'Спасибо! Пожелания сохранены' : 'Thanks! Wishes saved')
          : (ru ? 'Пожелания сохранены локально' : 'Wishes saved locally'),
      );
    } finally {
      setBusy(false);
    }
  };

  const copy = COPY[tab];

  return (
    <div className="survey-panel">
      <div className="survey-card">
        <div className="survey-head">
          <span className="survey-badge-icon"><IconSparkles size={18} /></span>
          <div>
            <h3>{ru ? 'Что улучшить в Sonara?' : 'What should we improve in Sonara?'}</h3>
            <p>{ru ? 'Расскажите о себе и пожеланиях: что добавить, убрать или изменить' : 'Tell us about yourself and your wishes: what to add, remove or change'}</p>
          </div>
          {entry && (
            <span className="survey-done" title={ru ? 'Пожелания отправлены' : 'Wishes sent'}>
              <IconCheck size={14} />
            </span>
          )}
        </div>

        <div className="survey-section">
          <label>{ru ? 'Из какой страны вы?' : 'Which country are you from?'}</label>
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
          <label>{ru ? 'Каким источником больше пользуетесь?' : 'Which music source do you use most?'}</label>
          <div className="survey-chips">
            {SURVEY_SOURCES.map((item) => (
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
                {ru ? item.ru : item.en}
              </button>
            ))}
          </div>
        </div>

        <div className="survey-section">
          <label>{ru ? 'Пожелания по функциям' : 'Feature wishes'}</label>
          <p className="survey-hint">{ru ? 'Что стоит добавить, убрать или изменить в Sonara?' : 'What should be added, removed or changed in Sonara?'}</p>
        </div>

        <div className="survey-tabs" role="tablist" aria-label={ru ? 'Тип пожелания' : 'Wish type'}>
          {TABS.map(({ id, ru: ruLabel, en, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className="survey-tab"
              data-haptic="custom"
              onClick={() => {
                haptic('selection');
                setTab(id);
              }}
            >
              <Icon size={15} />
              <span>{ru ? ruLabel : en}</span>
              {counts[id] > 0 && <i className="survey-tab-count">{counts[id]}</i>}
            </button>
          ))}
        </div>

        <div className="survey-section" role="tabpanel">
          <label>{ru ? copy.titleRu : copy.titleEn}</label>
          <p className="survey-hint">{ru ? copy.hintRu : copy.hintEn}</p>

          {tab !== 'add' && (
            <div className="survey-chips survey-feature-chips">
              {SURVEY_FEATURES.map((feature) => (
                <button
                  key={feature.id}
                  type="button"
                  className="filter-chip"
                  data-haptic="custom"
                  aria-pressed={list.includes(feature.id)}
                  onClick={() => toggleFeature(feature.id)}
                >
                  {ru ? feature.ru : feature.en}
                </button>
              ))}
            </div>
          )}

          <textarea
            className="profile-bio-input survey-textarea"
            rows={tab === 'add' ? 4 : 3}
            maxLength={500}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={ru ? copy.placeholderRu : copy.placeholderEn}
          />
          <div className="survey-counter">{text.length}/500</div>
        </div>

        <button
          type="button"
          className="btn primary survey-submit"
          disabled={busy || !hasContent}
          onClick={() => void onSave()}
        >
          {busy
            ? <span className="spinner dark" />
            : <span>{entry ? (ru ? 'Обновить пожелания' : 'Update wishes') : (ru ? 'Отправить пожелания' : 'Send wishes')}</span>}
        </button>
      </div>
    </div>
  );
}
