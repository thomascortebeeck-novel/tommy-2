import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { VideoModal } from '@/components/VideoModal';
import { Capacitor } from '@capacitor/core';
import { StoryCarousel } from '@/components/StoryCarousel';
import { HeroIntro } from '@/components/landing/HeroIntro';
import { HeroStepsScrollPath } from '@/components/landing/HeroStepsScrollPath';
import { StoriesForEveryOne } from '@/components/landing/StoriesForEveryOne';
import { ExampleBooks } from '@/components/landing/ExampleBooks';
import { ScrollExpandVideo } from '@/components/landing/ScrollExpandVideo';
import { AnimatedCardStack } from '@/components/landing/AnimatedCardStack';
import { HandwritingText } from '@/components/landing/HandwritingText';
import { AboutUs } from '@/components/landing/AboutUs';
import { DoodleRibbon } from '@/components/landing/DoodleRibbon';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { useFirstStory } from '@/hooks/useFirstStory';
import { BookOpen, Palette, Volume2, Video, Download, Sparkles, Users, Globe, Heart, Facebook, Twitter, Instagram, Linkedin, ChevronDown } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import heroImage from '@/assets/hero-image.jpg';
import logoBlack from '@/assets/logos/Logopackage/RGB/black/Kidsnovel_B_RGB.png';
import logoColor from '@/assets/logos/Logopackage/RGB/color/Kidsnovel_C_RGB.png';
import logoWhite from '@/assets/logos/Logopackage/RGB/white/Kidsnovel_W_RGB.png';
const Landing: React.FC = () => {
  const { t } = useTranslation();
  const [showVideoModal, setShowVideoModal] = useState(false);
  const [logoHover, setLogoHover] = useState(false);
  const {
    user
  } = useAuth();
  const {
    storyData,
    loading
  } = useFirstStory();
  const pricing = [{
    tokens: 20,
    price: 4.99,
    pricePerToken: 0.25,
    popular: false
  }, {
    tokens: 50,
    price: 9.99,
    pricePerToken: 0.20,
    popular: true
  }, {
    tokens: 100,
    price: 17.49,
    pricePerToken: 0.17,
    popular: false
  }];
  const faqData = [{
    question: t('landing.faq.q1'),
    answer: t('landing.faq.a1')
  }, {
    question: t('landing.faq.q2'),
    answer: t('landing.faq.a2')
  }, {
    question: t('landing.faq.q3'),
    answer: t('landing.faq.a3')
  }, {
    question: t('landing.faq.q4'),
    answer: t('landing.faq.a4')
  }, {
    question: t('landing.faq.q5'),
    answer: t('landing.faq.a5')
  }, {
    question: t('landing.faq.q6'),
    answer: t('landing.faq.a6')
  }, {
    question: t('landing.faq.q7'),
    answer: t('landing.faq.a7')
  }, {
    question: t('landing.faq.q8'),
    answer: t('landing.faq.a8')
  }, {
    question: t('landing.faq.q9'),
    answer: t('landing.faq.a9')
  }, {
    question: t('landing.faq.q10'),
    answer: t('landing.faq.a10')
  }, {
    question: t('landing.faq.q11'),
    answer: t('landing.faq.a11')
  }, {
    question: t('landing.faq.q12'),
    answer: t('landing.faq.a12')
  }];

  const navigate = useNavigate();
  const isNative = Capacitor.isNativePlatform();
  useEffect(() => {
    if (user) {
      navigate('/app/home', { replace: true });
    } else if (isNative) {
      navigate('/auth/welcome', { replace: true });
    }
  }, [user, isNative, navigate]);
  return <div className="min-h-screen bg-background">
      {/* Header — floating pill navbar */}
      <header style={{ position: 'fixed', top: 14, left: 0, right: 0, zIndex: 50, display: 'flex', justifyContent: 'center', padding: '0 16px', pointerEvents: 'none' }}>
        <div style={{
          pointerEvents: 'auto',
          background: 'rgba(251,242,166,0.95)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          borderRadius: 9999,
          padding: 'clamp(8px,1.1vw,12px) clamp(16px,2vw,28px)',
          display: 'flex',
          alignItems: 'center',
          gap: 'clamp(18px,2.8vw,36px)',
          border: '1px solid rgba(26,26,46,0.10)',
          boxShadow: '0 4px 28px rgba(26,26,46,0.10), 0 1px 4px rgba(26,26,46,0.06)',
          width: 'fit-content',
          maxWidth: 'calc(100vw - 32px)',
        }}>
          <span
            onMouseEnter={() => setLogoHover(true)}
            onMouseLeave={() => setLogoHover(false)}
            style={{
              background: logoHover ? '#1a1a2e' : 'transparent',
              borderRadius: 9999,
              padding: '7px 16px',
              display: 'inline-flex',
              alignItems: 'center',
              flexShrink: 0,
              boxShadow: logoHover ? '0 2px 8px rgba(26,26,46,0.18)' : 'none',
              transition: 'background 0.25s ease, box-shadow 0.25s ease',
              cursor: 'pointer',
            }}
          >
            <img
              src={logoHover ? logoColor : logoBlack}
              alt="KidsNovel"
              style={{ height: 'clamp(24px,2.6vw,32px)', display: 'block' }}
            />
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'clamp(8px,1.2vw,14px)' }}>
            <button
              onClick={() => navigate('/auth/signin')}
              style={{
                background: 'transparent',
                color: '#1a1a2e',
                border: '1.5px solid transparent',
                borderRadius: 9999,
                padding: '0 clamp(14px,1.4vw,20px)',
                height: 'clamp(32px,3.2vw,40px)',
                fontSize: 'clamp(12px,1.05vw,14px)',
                fontWeight: 600,
                cursor: 'pointer',
                fontFamily: "'Urbanist', system-ui, sans-serif",
                whiteSpace: 'nowrap',
                lineHeight: 1,
                transition: 'background .2s, color .2s, border-color .15s',
                display: 'inline-flex',
                alignItems: 'center',
              }}
              onMouseEnter={e => {
                e.currentTarget.style.background = 'rgba(26,26,46,0.08)';
              }}
              onMouseLeave={e => {
                e.currentTarget.style.background = 'transparent';
              }}
            >
              {t('common.getStarted')}
            </button>
            <div style={{ height: 'clamp(32px,3.2vw,40px)', display: 'flex', alignItems: 'center' }}>
              <LanguageSwitcher />
            </div>
          </div>
        </div>
      </header>

      {/* Hero — static above-the-fold (text + BookCoverGrid) */}
      <HeroIntro onWatchVideo={() => setShowVideoModal(true)} />

      <HeroStepsScrollPath />

      {/* Stories for Every Age, Theme & Language */}
      <section className="py-20 px-4 relative overflow-hidden">
        {/* Thick ribbon path draws itself on scroll — dex.camera style */}
        <DoodleRibbon />
        {/* Animated background blobs — inspired by dex.camera */}
        <div aria-hidden="true" className="landing-blob landing-blob-1" style={{
          position: 'absolute', top: '-10%', left: '-6%',
          width: 'clamp(280px, 42vw, 540px)', height: 'clamp(280px, 42vw, 540px)',
          borderRadius: '60% 40% 55% 45% / 50% 62% 38% 50%',
          background: 'radial-gradient(ellipse at 40% 40%, rgba(179,213,246,0.32) 0%, rgba(179,213,246,0.08) 55%, transparent 75%)',
          pointerEvents: 'none', zIndex: 0,
        }} />
        <div aria-hidden="true" className="landing-blob landing-blob-2" style={{
          position: 'absolute', bottom: '-8%', right: '-5%',
          width: 'clamp(240px, 36vw, 460px)', height: 'clamp(240px, 36vw, 460px)',
          borderRadius: '45% 55% 38% 62% / 58% 42% 58% 42%',
          background: 'radial-gradient(ellipse at 55% 55%, rgba(251,242,166,0.36) 0%, rgba(251,242,166,0.08) 55%, transparent 75%)',
          pointerEvents: 'none', zIndex: 0,
        }} />
        <div aria-hidden="true" className="landing-blob landing-blob-3" style={{
          position: 'absolute', top: '38%', right: '4%',
          width: 'clamp(160px, 24vw, 320px)', height: 'clamp(160px, 24vw, 320px)',
          borderRadius: '52% 48% 38% 62% / 38% 62% 52% 48%',
          background: 'radial-gradient(ellipse at 45% 45%, rgba(226,221,247,0.30) 0%, rgba(226,221,247,0.06) 58%, transparent 78%)',
          pointerEvents: 'none', zIndex: 0,
        }} />
        <div className="container mx-auto max-w-6xl relative" style={{ zIndex: 1 }}>
          <div className="text-center space-y-4 mb-12">
            <h2 className="text-4xl">{t('landing.storiesForEveryone.title')}</h2>
            <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
              {t('landing.storiesForEveryone.subtitle')}
            </p>
          </div>
          <StoriesForEveryOne onCtaClick={() => () => navigate('/auth/signin')} />
        </div>
      </section>

      {/* Example Books */}
      <section className="relative py-20 px-4">
        <div className="relative bg-vanilla-light py-20 -mx-4 px-4">
          <div className="container mx-auto max-w-6xl">
            <div className="text-center space-y-4 mb-12">
              <h2 className="text-4xl">{t('landing.hero.exampleBooks')}</h2>
              <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
                See what families are creating with KidsNovel
              </p>
            </div>
            <ExampleBooks onCtaClick={() => () => navigate('/auth/signin')} />
          </div>
        </div>
      </section>

      {/* Video Section — scroll-expansion hero */}
      <ScrollExpandVideo
        onPlay={() => setShowVideoModal(true)}
        title={t('landing.video.title')}
        subtitle={t('landing.video.subtitle')}
      />

      {/* Testimonials — animated scroll-driven card stack */}
      <section className="relative bg-vanilla-light">
        {/* Top wave */}
        <div className="absolute top-0 left-0 w-full overflow-hidden">
          <svg viewBox="0 0 1200 120" className="relative block w-full h-8 fill-background">
            <path d="M0,0V46.29c47.79,22.2,103.59,32.17,158,28,70.36-5.37,136.33-33.31,206.8-37.5C438.64,32.43,512.34,53.67,583,72.05c69.27,18,138.3,24.88,209.4,13.08,36.15-6,69.85-17.84,104.45-29.34C989.49,25,1113-14.29,1200,52.47V0Z"></path>
          </svg>
        </div>

        {/* Section header — visible above the sticky scroll area */}
        <div className="text-center space-y-4 pt-28 pb-8 px-4">
          <h2 className="text-4xl">{t('landing.testimonials.title')}</h2>
          <p className="text-xl text-muted-foreground">
            {t('landing.testimonials.subtitle')}
          </p>
        </div>

        {/* Scroll-driven card stack */}
        <AnimatedCardStack />

        {/* Bottom wave */}
        <div className="absolute bottom-0 left-0 w-full overflow-hidden rotate-180">
          <svg viewBox="0 0 1200 120" className="relative block w-full h-8 fill-background">
            <path d="M0,0V46.29c47.79,22.2,103.59,32.17,158,28,70.36-5.37,136.33-33.31,206.8-37.5C438.64,32.43,512.34,53.67,583,72.05c69.27,18,138.3,24.88,209.4,13.08,36.15-6,69.85-17.84,104.45-29.34C989.49,25,1113-14.29,1200,52.47V0Z"></path>
          </svg>
        </div>
      </section>

      {/* Pricing */}
      <section className="py-20 px-4">
        <div className="container mx-auto max-w-5xl">
          <div className="text-center space-y-4 mb-16">
            <h2 className="text-4xl font-bold">{t('landing.pricing.title')}</h2>
            <p className="text-xl text-muted-foreground">
              {t('landing.pricing.subtitle')}
            </p>
            <p className="text-sm text-muted-foreground/70">
              {t('landing.pricing.support')}
            </p>
          </div>

          <div className="flex gap-4 overflow-x-auto pb-6 pt-3 px-2 snap-x snap-mandatory scrollbar-hide md:grid md:grid-cols-3 md:gap-8 md:overflow-visible md:px-0 md:pb-0" style={{ scrollbarWidth: 'none' }}>
            {pricing.map((pack, index) => <Card key={index} className={`relative p-8 hover:shadow-card transition-smooth animate-scale-in flex-shrink-0 w-[78vw] max-w-[320px] snap-center md:w-auto md:max-w-none ${pack.popular ? 'ring-2 ring-primary shadow-card md:scale-105' : ''}`} style={{
            animationDelay: `${index * 150}ms`
          }}>
                {pack.popular && <Badge className="absolute -top-3 left-1/2 transform -translate-x-1/2 bg-primary text-foreground">
                    {t('landing.pricing.mostPopular')}
                  </Badge>}
                <CardHeader className="text-center pb-4">
                  <CardTitle className="text-3xl mb-4">{pack.tokens} {t('common.tokens')}</CardTitle>
                  <div className="space-y-2">
                    <div className="text-5xl font-bold">{'\u20AC'}{pack.price}</div>
                  </div>
                </CardHeader>
                <CardContent className="pt-0 space-y-4">
                  <p className="text-sm text-muted-foreground text-center">
                    {t('landing.pricing.pagesValue', { pages: pack.tokens })}
                  </p>
                  <Button className="w-full py-6 text-lg" variant={pack.popular ? "hero" : "outline"} onClick={() => {
                navigate('/auth/signin');
              }}>
                    {t('common.getStarted')}
                  </Button>
                </CardContent>
              </Card>)}
          </div>
        </div>
      </section>

      {/* About Us — founder section */}
      <AboutUs />

      {/* FAQ Section */}
      <section className="relative py-20 px-4">
        <div className="absolute top-0 left-0 w-full overflow-hidden">
          <svg viewBox="0 0 1200 120" className="relative block w-full h-8 fill-vanilla-light">
            <path d="M0,0V46.29c47.79,22.2,103.59,32.17,158,28,70.36-5.37,136.33-33.31,206.8-37.5C438.64,32.43,512.34,53.67,583,72.05c69.27,18,138.3,24.88,209.4,13.08,36.15-6,69.85-17.84,104.45-29.34C989.49,25,1113-14.29,1200,52.47V0Z"></path>
          </svg>
        </div>
        <div className="relative bg-vanilla-light py-20">
          <div className="container mx-auto max-w-4xl">
            <div className="text-center space-y-4 mb-16">
              <h2 className="text-4xl font-bold">{t('landing.faq.title')}</h2>
              <p className="text-xl text-muted-foreground">
                {t('landing.faq.subtitle')}
              </p>
            </div>

            <Card className="max-w-3xl mx-auto">
              <CardContent className="pt-6">
                <Accordion type="single" collapsible className="w-full">
                  {faqData.map((faq, index) => <AccordionItem key={index} value={`item-${index}`}>
                      <AccordionTrigger className="text-left text-foreground hover:text-foreground/80">
                        {faq.question}
                      </AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">
                        {faq.answer}
                      </AccordionContent>
                    </AccordionItem>)}
                </Accordion>
              </CardContent>
            </Card>
          </div>
        </div>
        <div className="absolute bottom-0 left-0 w-full overflow-hidden rotate-180">
          <svg viewBox="0 0 1200 120" className="relative block w-full h-8 fill-vanilla-light">
            <path d="M0,0V46.29c47.79,22.2,103.59,32.17,158,28,70.36-5.37,136.33-33.31,206.8-37.5C438.64,32.43,512.34,53.67,583,72.05c69.27,18,138.3,24.88,209.4,13.08,36.15-6,69.85-17.84,104.45-29.34C989.49,25,1113-14.29,1200,52.47V0Z"></path>
          </svg>
        </div>
      </section>

      {/* Final CTA Section */}
      <section className="relative py-20 px-4">
        {/* Curved top border */}
        <div className="absolute top-0 left-0 w-full overflow-hidden">
          <svg viewBox="0 0 1200 120" className="relative block w-full h-8 fill-vanilla-light">
            <path d="M0,0V46.29c47.79,22.2,103.59,32.17,158,28,70.36-5.37,136.33-33.31,206.8-37.5C438.64,32.43,512.34,53.67,583,72.05c69.27,18,138.3,24.88,209.4,13.08,36.15-6,69.85-17.84,104.45-29.34C989.49,25,1113-14.29,1200,52.47V0Z"></path>
          </svg>
        </div>

        <div className="relative bg-vanilla-light py-20">
          <div className="container mx-auto max-w-4xl text-center space-y-8">
            <div className="space-y-4">
              <h2 className="text-4xl font-bold">
                <HandwritingText text={t('landing.cta.title')} delay={200} />
              </h2>
            </div>


            <Button variant="hero" size="xl" onClick={() => navigate('/auth/signin')}>
              {t('landing.cta.button')}
            </Button>
          </div>
        </div>

        {/* Curved bottom border */}
        <div className="absolute bottom-0 left-0 w-full overflow-hidden rotate-180">
          <svg viewBox="0 0 1200 120" className="relative block w-full h-8 fill-vanilla-light">
            <path d="M0,0V46.29c47.79,22.2,103.59,32.17,158,28,70.36-5.37,136.33-33.31,206.8-37.5C438.64,32.43,512.34,53.67,583,72.05c69.27,18,138.3,24.88,209.4,13.08,36.15-6,69.85-17.84,104.45-29.34C989.49,25,1113-14.29,1200,52.47V0Z"></path>
          </svg>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#1a1a2e] text-white py-16 px-4">
        <div className="container mx-auto max-w-6xl">
          <div className="grid md:grid-cols-3 gap-8">
            {/* Company Info */}
            <div className="space-y-4">
              <img src={logoWhite} alt="KidsNovel" className="h-10" />
              <p className="text-white/70">{t('landing.footer.tagline')}</p>
              {/* Social Media */}
              <div className="flex space-x-4">
                <a href="#" className="hover:text-white/80 transition-colors">
                  <Instagram className="h-6 w-6" />
                </a>
                <a href="#" className="hover:text-white/80 transition-colors">
                  <Facebook className="h-6 w-6" />
                </a>
                <a href="#" className="hover:text-white/80 transition-colors">
                  <Twitter className="h-6 w-6" />
                </a>
                <a href="#" className="hover:text-white/80 transition-colors">
                  <Linkedin className="h-6 w-6" />
                </a>
              </div>
            </div>

            {/* Company Links */}
            <div className="space-y-4">
              <h4 className="text-lg font-semibold">{t('landing.footer.company')}</h4>
              <div className="space-y-2">
                <a href="#" className="block hover:text-white/80 transition-colors">{t('landing.footer.aboutUs')}</a>
                <a href="/app/support" className="block hover:text-white/80 transition-colors">{t('landing.footer.contactUs')}</a>
              </div>
            </div>

            {/* Legal Links */}
            <div className="space-y-4">
              <h4 className="text-lg font-semibold">{t('landing.footer.legal')}</h4>
              <div className="space-y-2">
                <a href="/privacy" className="block hover:text-white/80 transition-colors">{t('landing.footer.privacy')}</a>
                <a href="/terms" className="block hover:text-white/80 transition-colors">{t('landing.footer.terms')}</a>
              </div>
            </div>

          </div>

          {/* Copyright */}
          <div className="border-t border-white/20 mt-12 pt-8 text-center">
            <p className="text-white/50">
              {t('landing.footer.copyright')}
            </p>
          </div>
        </div>
      </footer>

      <VideoModal open={showVideoModal} onOpenChange={setShowVideoModal} />

      <style>{`
        .landing-blob-1 { animation: blobFloat1 14s ease-in-out infinite; }
        .landing-blob-2 { animation: blobFloat2 18s ease-in-out infinite; }
        .landing-blob-3 { animation: blobFloat3 22s ease-in-out infinite; }
        @keyframes blobFloat1 {
          0%,100% { transform: translate(0,0) scale(1) rotate(0deg); }
          30%     { transform: translate(3%,4%) scale(1.06) rotate(4deg); }
          65%     { transform: translate(-2%,2%) scale(0.96) rotate(-3deg); }
        }
        @keyframes blobFloat2 {
          0%,100% { transform: translate(0,0) scale(1) rotate(0deg); }
          35%     { transform: translate(-4%,-3%) scale(1.05) rotate(-5deg); }
          70%     { transform: translate(2%,-1%) scale(0.97) rotate(3deg); }
        }
        @keyframes blobFloat3 {
          0%,100% { transform: translate(0,0) scale(1) rotate(0deg); }
          25%     { transform: translate(-2%,4%) scale(1.07) rotate(6deg); }
          75%     { transform: translate(3%,-2%) scale(0.95) rotate(-4deg); }
        }
      `}</style>
    </div>;
};
export default Landing;
