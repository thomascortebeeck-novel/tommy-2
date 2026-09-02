import React, { useRef, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

interface StoriesForEveryOneProps {
  onCtaClick: () => void;
}

const ageRanges = [
  { key: 'toddlers',     emoji: '👶' },
  { key: 'earlyReaders', emoji: '🧒' },
  { key: 'youngReaders', emoji: '📖' },
];

const themes = [
  { key: 'adventure',   emoji: '⚔️' },
  { key: 'fantasy',     emoji: '🧚' },
  { key: 'friendship',  emoji: '🤝' },
  { key: 'animals',     emoji: '🐾' },
  { key: 'space',       emoji: '🚀' },
  { key: 'dinosaurs',   emoji: '🦕' },
  { key: 'pirates',     emoji: '🏴‍☠️' },
  { key: 'superheroes', emoji: '🦸' },
  { key: 'unicorns',    emoji: '🦄' },
  { key: 'birthday',    emoji: '🎂' },
  { key: 'christmas',   emoji: '🎄' },
  { key: 'halloween',   emoji: '🎃' },
  { key: 'easter',      emoji: '🐣', hideMobile: true },
  { key: 'school',      emoji: '📚', hideMobile: true },
] as const;

const languages = [
  { code: 'en', country: 'gb', name: 'English' },
  { code: 'nl', country: 'nl', name: 'Nederlands' },
  { code: 'fr', country: 'fr', name: 'Français' },
  { code: 'de', country: 'de', name: 'Deutsch' },
  { code: 'es', country: 'es', name: 'Español' },
];

/** Hook: returns true once the element has intersected the viewport. */
function useVisible(threshold = 0.15) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const obs = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) setVisible(true); },
      { threshold },
    );
    if (ref.current) obs.observe(ref.current);
    return () => obs.disconnect();
  }, [threshold]);
  return { ref, visible };
}

/** Shared animated item wrapper. */
const FadeUp: React.FC<{
  visible: boolean;
  delay: number;
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ visible, delay, children, style }) => (
  <div
    style={{
      opacity: visible ? 1 : 0,
      transform: visible ? 'translateY(0px)' : 'translateY(24px)',
      transition: `opacity 0.55s ease ${delay}ms, transform 0.55s cubic-bezier(0.34,1.3,0.64,1) ${delay}ms`,
      ...style,
    }}
  >
    {children}
  </div>
);

export const StoriesForEveryOne: React.FC<StoriesForEveryOneProps> = ({ onCtaClick }) => {
  const { t } = useTranslation();

  const ages    = useVisible(0.2);
  const themeS  = useVisible(0.1);
  const custom  = useVisible(0.3);
  const langs   = useVisible(0.3);

  return (
    <div className="space-y-16">

      {/* ── Age Ranges ──────────────────────────────────── */}
      <div ref={ages.ref}>
        <FadeUp visible={ages.visible} delay={0}>
          <h3 className="text-2xl text-center mb-8">{t('landing.storiesForEveryone.booksForEveryAge')}</h3>
        </FadeUp>

        {/* Desktop grid */}
        <div className="hidden md:grid grid-cols-3 gap-4 max-w-3xl mx-auto">
          {ageRanges.map((age, i) => (
            <FadeUp key={age.key} visible={ages.visible} delay={80 + i * 100}>
              <Card
                className="p-6 text-center cursor-pointer hover:shadow-card transition-all duration-200 hover:scale-105 bg-vanilla border-vanilla/50 h-full"
                onClick={onCtaClick}
              >
                <span className="text-4xl block mb-3">{age.emoji}</span>
                <h4 className="font-semibold text-foreground">{t(`landing.ages.${age.key}`)}</h4>
                <p className="text-sm text-primary font-medium">{t(`landing.ages.${age.key}Age`)}</p>
                <p className="text-xs text-muted-foreground mt-1">{t(`landing.ages.${age.key}Desc`)}</p>
              </Card>
            </FadeUp>
          ))}
        </div>

        {/* Mobile horizontal scroll */}
        <div className="md:hidden">
          <div
            className="flex gap-4 overflow-x-auto scrollbar-hide px-4 snap-x snap-mandatory pb-2"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            {ageRanges.map((age, i) => (
              <FadeUp key={age.key} visible={ages.visible} delay={80 + i * 100} style={{ flexShrink: 0 }}>
                <Card
                  className="w-[200px] p-6 text-center cursor-pointer hover:shadow-card transition-all duration-200 bg-vanilla border-vanilla/50 snap-center"
                  onClick={onCtaClick}
                >
                  <span className="text-4xl block mb-3">{age.emoji}</span>
                  <h4 className="font-semibold text-foreground">{t(`landing.ages.${age.key}`)}</h4>
                  <p className="text-sm text-primary font-medium">{t(`landing.ages.${age.key}Age`)}</p>
                  <p className="text-xs text-muted-foreground mt-1">{t(`landing.ages.${age.key}Desc`)}</p>
                </Card>
              </FadeUp>
            ))}
          </div>
        </div>
      </div>

      {/* ── Themes ──────────────────────────────────────── */}
      <div ref={themeS.ref}>
        <FadeUp visible={themeS.visible} delay={0}>
          <h3 className="text-2xl text-center mb-8">{t('landing.storiesForEveryone.chooseTheme')}</h3>
        </FadeUp>

        <div className="grid grid-cols-4 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 gap-3">
          {themes.map((theme, i) => (
            <FadeUp
              key={theme.key}
              visible={themeS.visible}
              delay={40 + i * 40}
              style={'hideMobile' in theme && theme.hideMobile ? { display: 'none' } : undefined}
            >
              <button
                onClick={onCtaClick}
                className={`w-full flex flex-col items-center gap-2 p-3 rounded-xl bg-card hover:bg-primary/10 hover:shadow-sm transition-all duration-200 cursor-pointer ${'hideMobile' in theme && theme.hideMobile ? 'hidden sm:flex' : ''}`}
              >
                <span className="text-2xl">{theme.emoji}</span>
                <span className="text-xs font-medium text-foreground leading-tight text-center">
                  {t(`landing.themes.${theme.key}`)}
                </span>
              </button>
            </FadeUp>
          ))}
        </div>
      </div>

      {/* ── Custom Story CTA ────────────────────────────── */}
      <div ref={custom.ref}>
        <FadeUp visible={custom.visible} delay={0}>
          <h3 className="text-2xl text-center mb-8">{t('landing.storiesForEveryone.customStoryTitle')}</h3>
        </FadeUp>
        <FadeUp visible={custom.visible} delay={120}>
          <div className="text-center space-y-4">
            <p className="text-muted-foreground max-w-lg mx-auto">
              {t('landing.storiesForEveryone.customStoryDesc')}
            </p>
            <Button variant="hero" size="lg" onClick={onCtaClick}>
              {t('landing.storiesForEveryone.customStoryCta')}
            </Button>
          </div>
        </FadeUp>
      </div>

      {/* ── Languages ───────────────────────────────────── */}
      <div ref={langs.ref}>
        <FadeUp visible={langs.visible} delay={0}>
          <h3 className="text-2xl text-center mb-8">{t('landing.storiesForEveryone.languages')}</h3>
        </FadeUp>
        <div className="flex justify-center gap-4 sm:gap-6">
          {languages.map((lang, i) => (
            <FadeUp key={lang.code} visible={langs.visible} delay={60 + i * 80}>
              <div className="flex flex-col items-center gap-1.5">
                <img
                  src={`https://flagcdn.com/48x36/${lang.country}.png`}
                  srcSet={`https://flagcdn.com/96x72/${lang.country}.png 2x`}
                  alt={lang.name}
                  className="w-10 h-7 sm:w-12 sm:h-9 rounded-sm object-cover"
                />
                <span className="text-xs sm:text-sm font-medium text-foreground">{lang.name}</span>
              </div>
            </FadeUp>
          ))}
        </div>
      </div>

    </div>
  );
};
