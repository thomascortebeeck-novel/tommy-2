import React from 'react';
import { Card } from '@/components/ui/card';

interface Testimonial {
  name: string;
  childAge: string;
  review: string;
  rating: number;
  photoUrl: string | null; // Set to a real URL when photo is available
  avatarColor: string;     // Fallback gradient when no photo
}

const testimonials: Testimonial[] = [
  {
    name: 'Sarah M.',
    childAge: "Daughter, 5 years",
    review: "KidsNovel has transformed bedtime in our house! My daughter loves seeing herself as the main character. The quality is amazing and the personalization is perfect.",
    rating: 5,
    photoUrl: null,
    avatarColor: 'linear-gradient(135deg, #b3d5f6 0%, #8ec6f0 100%)',
  },
  {
    name: 'Michael R.',
    childAge: "Son & Daughter, 4 & 7 years",
    review: "As a father of two, I was looking for something special to bond with my kids. The stories are engaging and the illustrations are stunning!",
    rating: 5,
    photoUrl: null,
    avatarColor: 'linear-gradient(135deg, #fbf2a6 0%, #f5e668 100%)',
  },
  {
    name: 'Emma L.',
    childAge: "Twins, 6 years",
    review: "My twins absolutely love their personalized stories! The different art styles mean each story feels unique. We've already created 8 books!",
    rating: 5,
    photoUrl: null,
    avatarColor: 'linear-gradient(135deg, #c8f0c8 0%, #8ed88e 100%)',
  },
  {
    name: 'Jan V.',
    childAge: "Son, 3 years",
    review: "Geweldig! Mijn zoontje vraagt elke avond om zijn eigen verhaal. De Nederlandse vertalingen zijn perfect.",
    rating: 5,
    photoUrl: null,
    avatarColor: 'linear-gradient(135deg, #f0c8e0 0%, #e08ec8 100%)',
  },
];

export const Testimonials: React.FC = () => {
  return (
    <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
      {testimonials.map((t, i) => (
        <Card
          key={i}
          className="p-6 hover:shadow-card transition-all duration-200 animate-fade-in"
          style={{ animationDelay: `${i * 100}ms` }}
        >
          {/* Photo + name */}
          <div className="flex items-center gap-3 mb-4">
            <div
              className="w-14 h-14 rounded-full flex-shrink-0 overflow-hidden"
              style={{
                background: t.photoUrl ? undefined : t.avatarColor,
                boxShadow: '0 2px 8px rgba(26,26,46,0.10)',
              }}
            >
              {t.photoUrl ? (
                <img src={t.photoUrl} alt={t.name} className="w-full h-full object-cover" />
              ) : (
                /* Placeholder silhouette — swap photoUrl to a real image URL when ready */
                <svg viewBox="0 0 56 56" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
                  <circle cx="28" cy="22" r="10" fill="rgba(255,255,255,0.65)" />
                  <ellipse cx="28" cy="46" rx="16" ry="11" fill="rgba(255,255,255,0.65)" />
                </svg>
              )}
            </div>
            <div>
              <p className="font-semibold text-foreground">{t.name}</p>
              <p className="text-xs text-muted-foreground">{t.childAge}</p>
            </div>
          </div>

          {/* Stars */}
          <div className="flex gap-0.5 mb-3">
            {Array.from({ length: t.rating }).map((_, j) => (
              <span key={j} className="text-yellow-400 text-sm">&#9733;</span>
            ))}
          </div>

          {/* Review */}
          <p className="text-sm text-muted-foreground leading-relaxed">"{t.review}"</p>
        </Card>
      ))}
    </div>
  );
};
