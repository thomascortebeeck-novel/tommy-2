import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getStyleDisplayName } from '@/hooks/useCharacterStyles';
interface StoryPage {
  page_no: number;
  text: string;
  image_url: string;
}

interface StoryCharacter {
  name: string;
  image_url: string;
  role: string;
  source: string;
}

interface ExampleBook {
  id: string;
  title: string;
  summary: string;
  child_age: number;
  language: string;
  theme: string;
  interest: string;
  cover_url: string;
  style: string;
  pages: StoryPage[];
  characters: StoryCharacter[];
}

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080';
const PROD_API = 'https://kidsnovel-gateway-633811229890.europe-west1.run.app';

const FS = 'https://firebasestorage.googleapis.com/v0/b/kidsnovel-6080e.firebasestorage.app/o';
const SI = `${FS}/story-images%2F5974341a-e1a9-4fbe-ade5-69583970f22f`;
const CI = `${FS}/story-images%2FEIAHaJMEzwQmSs1m39Pt1T1In142%2F5974341a-e1a9-4fbe-ade5-69583970f22f`;

const FALLBACK_BOOK: ExampleBook = {
  id: '5974341a-e1a9-4fbe-ade5-69583970f22f',
  title: 'Julie and Thomas at the Antwerp Zoo',
  summary: 'Julie and Thomas visit the Antwerp Zoo and meet amazing animals for the very first time!',
  child_age: 2,
  language: 'en',
  theme: null,
  interest: null,
  cover_url: `${FS}/story-covers%2FEIAHaJMEzwQmSs1m39Pt1T1In142%2F5974341a-e1a9-4fbe-ade5-69583970f22f%2Fcover_1776416312211.png?alt=media`,
  style: '3D Cartoon',
  pages: [
    { page_no: 1, text: 'Julie and Thomas go to the zoo!',     image_url: `${SI}%2Fpage_1_1776416573798.png?alt=media` },
    { page_no: 2, text: 'Look! Penguins waddle. Waddle, waddle!', image_url: `${SI}%2Fpage_2_1776416574827.png?alt=media` },
    { page_no: 3, text: 'Big lion roars! Roar, roar, roar!',   image_url: `${SI}%2Fpage_3_1776417511522.png?alt=media` },
    { page_no: 4, text: 'Tall giraffe! Stretch up high!',      image_url: `${SI}%2Fpage_4_1776416573541.png?alt=media` },
    { page_no: 5, text: 'Best day ever! Bye bye, zoo!',        image_url: `${SI}%2Fpage_5_1776416576764.png?alt=media` },
  ],
  characters: [
    { name: 'Julie',  image_url: `${CI}%2FJulie_1776416300192.png?alt=media`,  role: 'protagonist', source: 'user' },
    { name: 'Thomas', image_url: `${CI}%2FThomas_1776416298812.png?alt=media`, role: 'protagonist', source: 'user' },
  ],
};

const BookCard: React.FC<{ book: ExampleBook; onCtaClick: () => void }> = ({ book, onCtaClick }) => {
  const [currentSlide, setCurrentSlide] = useState(0);
  const totalSlides = 1 + book.pages.length;

  const next = () => setCurrentSlide((s) => (s < totalSlides - 1 ? s + 1 : 0));
  const prev = () => setCurrentSlide((s) => (s > 0 ? s - 1 : 0));

  const langMap: Record<string, string> = { en: 'English', nl: 'Nederlands', fr: 'Français', de: 'Deutsch', es: 'Español' };
  const pageText = currentSlide > 0 ? book.pages[currentSlide - 1]?.text?.replace(/^\s*Page\s*\d+[:.\-]?\s*/i, '').trim() : null;

  return (
    <Card
      className="flex-shrink-0 overflow-hidden hover:shadow-card transition-all duration-500 flex flex-col"
      style={{
        width: 'min(88vw, 400px)',
        height: 'min(78vh, 580px)',
        transform: 'rotate(-1.5deg)',
        transformOrigin: 'center bottom',
        boxShadow: '0 24px 64px -12px rgba(26,26,46,0.18), 0 8px 24px -4px rgba(26,26,46,0.10)',
      }}
      onMouseEnter={e => (e.currentTarget.style.transform = 'rotate(0deg) scale(1.015)')}
      onMouseLeave={e => (e.currentTarget.style.transform = 'rotate(-1.5deg)')}
    >
      {/* Image area — flex-1 fills all available space above the fixed footer */}
      <div className="relative overflow-hidden bg-vanilla-light flex-1 min-h-0">
        <img
          src={currentSlide === 0 ? book.cover_url : book.pages[currentSlide - 1]?.image_url}
          alt={currentSlide === 0 ? book.title : `Page ${currentSlide}`}
          className="w-full h-full object-cover"
        />

        {/* Page text — frosted glass overlay at bottom of image, no layout shift */}
        {pageText && (
          <div
            className="absolute bottom-0 left-0 right-0 px-4 py-3"
            style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.28) 70%, transparent 100%)' }}
          >
            <p className="text-white text-sm italic leading-snug drop-shadow">
              "{pageText}"
            </p>
          </div>
        )}

        {/* Nav arrows */}
        {currentSlide > 0 && (
          <button onClick={prev} className="absolute left-2 top-1/2 -translate-y-1/2 bg-white/80 backdrop-blur-sm rounded-full p-1.5 shadow-sm hover:bg-white">
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}
        {currentSlide < totalSlides - 1 && (
          <button onClick={next} className="absolute right-2 top-1/2 -translate-y-1/2 bg-white/80 backdrop-blur-sm rounded-full p-1.5 shadow-sm hover:bg-white">
            <ChevronRight className="h-4 w-4" />
          </button>
        )}

        {/* Style badge */}
        <div className="absolute top-3 right-3">
          <Badge className="bg-white/90 backdrop-blur-sm text-foreground text-xs font-medium">
            {getStyleDisplayName(book.style)}
          </Badge>
        </div>

        {/* Page label */}
        {currentSlide > 0 && (
          <div className="absolute top-3 left-3">
            <Badge className="bg-black/50 text-white text-xs">Page {currentSlide}</Badge>
          </div>
        )}

        {/* Dot indicators */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1" style={{ bottom: pageText ? '3.2rem' : '0.5rem' }}>
          {Array.from({ length: totalSlides }).map((_, i) => (
            <button
              key={i}
              onClick={() => setCurrentSlide(i)}
              className={`h-1.5 rounded-full transition-all ${i === currentSlide ? 'bg-white w-4' : 'bg-white/50 w-1.5'}`}
            />
          ))}
        </div>
      </div>

      {/* Fixed-height footer — never changes regardless of slide */}
      <div className="flex-shrink-0 px-4 py-3 space-y-2">
        <h4 className="text-sm font-semibold text-foreground leading-tight line-clamp-1">{book.title}</h4>

        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant="tag-age" className="text-xs">{book.child_age} years</Badge>
          {book.theme && <Badge variant="tag-theme" className="text-xs">{book.theme}</Badge>}
          <Badge variant="tag-language" className="text-xs">{langMap[book.language] || book.language}</Badge>
        </div>

        {book.characters.length > 0 && (
          <div className="grid grid-cols-2 gap-2 w-full">
            {book.characters.slice(0, 2).map((char, j) => (
              <div key={j} className="flex items-center gap-2.5 bg-vanilla-light border border-vanilla rounded-xl px-2.5 py-2 min-w-0">
                <div className="w-11 h-11 rounded-lg overflow-hidden border border-vanilla bg-white flex-shrink-0">
                  <img src={char.image_url} alt={char.name} className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground leading-tight truncate">{char.name}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        <Button variant="outline" size="sm" onClick={onCtaClick} className="w-full h-8 text-xs">
          Create Your Own
        </Button>
      </div>
    </Card>
  );
};

interface ExampleBooksProps {
  onCtaClick: () => void;
}

export const ExampleBooks: React.FC<ExampleBooksProps> = ({ onCtaClick }) => {
  const { i18n } = useTranslation();
  const [books, setBooks] = useState<ExampleBook[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchExamples = async () => {
      try {
        const resp = await fetch(`${API_URL}/api/stories/public/examples?language=${i18n.language}`);
        if (resp.ok) {
          const data = await resp.json();
          if (data.length > 0) { setBooks(data.slice(0, 1)); setLoading(false); return; }
        }
      } catch {}
      // Dev API empty — fall back to prod (no language filter, takes whatever is there)
      if (API_URL !== PROD_API) {
        try {
          const resp = await fetch(`${PROD_API}/api/stories/public/examples`);
          if (resp.ok) {
            const data = await resp.json();
            if (data.length > 0) { setBooks(data.slice(0, 1)); setLoading(false); return; }
          }
        } catch {}
      }
      setLoading(false);
    };
    fetchExamples();
  }, [i18n.language]);

  if (loading) {
    return (
      <div className="flex justify-center">
        {[1].map((i) => (
          <div key={i} className="w-[560px] h-[700px] rounded-2xl bg-muted/30 animate-pulse" />
        ))}
      </div>
    );
  }

  if (books.length === 0) {
    return (
      <div className="flex justify-center">
        <BookCard book={FALLBACK_BOOK} onCtaClick={onCtaClick} />
      </div>
    );
  }

  return (
    <div className="flex justify-center">
      {books.map((book) => (
        <BookCard key={book.id} book={book} onCtaClick={onCtaClick} />
      ))}
    </div>
  );
};
