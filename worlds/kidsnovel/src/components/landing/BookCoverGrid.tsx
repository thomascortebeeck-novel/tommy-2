import React from 'react';
import farmAnimals from '@/assets/story-examples/farm-animals.png';
import friendlyDragon from '@/assets/story-examples/friendly-dragon.png';
import lostTreasure from '@/assets/story-examples/lost-treasure.png';
import grandMatch from '@/assets/story-examples/grand-match.png';

const covers = [
  { src: farmAnimals, alt: 'Julissa y los Animales de la Granja', style: 'Watercolor', age: '4-6', language: 'ES', rotate: '-3deg' },
  { src: friendlyDragon, alt: 'Thomas en de Vriendelijke Draak', style: '2D Storybook', age: '5-7', language: 'NL', rotate: '2deg' },
  { src: lostTreasure, alt: 'Captain Julissa and the Lost Treasure', style: '3D Cartoon', age: '5-7', language: 'EN', rotate: '-1deg' },
  { src: grandMatch, alt: 'Jonas et le Grand Match', style: 'Anime', age: '6-8', language: 'FR', rotate: '3deg' },
];

export const BookCoverGrid: React.FC = () => {
  return (
    <div className="grid grid-cols-2 gap-4 max-w-md mx-auto">
      {covers.map((cover, i) => (
        <div
          key={i}
          className="relative group cursor-pointer"
          style={{ transform: `rotate(${cover.rotate})` }}
        >
          <div className="aspect-[3/4] rounded-xl overflow-hidden shadow-card transition-all duration-300 group-hover:shadow-lg group-hover:scale-105">
            <img
              src={cover.src}
              alt={cover.alt}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="absolute bottom-2 left-2 flex gap-1 items-center">
            <span className="bg-white/90 backdrop-blur-sm text-xs font-medium px-2 py-1 rounded-full text-foreground">
              {cover.style}
            </span>
            {/* Age tag is hidden on mobile — three chips wrap onto two lines and look cramped */}
            <span className="hidden sm:inline bg-white/90 backdrop-blur-sm text-xs font-medium px-2 py-1 rounded-full text-foreground">
              {cover.age} yrs
            </span>
            <span className="bg-white/90 backdrop-blur-sm text-xs font-medium px-2 py-1 rounded-full text-foreground">
              {cover.language}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
};
