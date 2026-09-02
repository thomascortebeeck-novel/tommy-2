import React from 'react';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from '@/components/ui/carousel';
import { Card, CardContent } from '@/components/ui/card';
interface StoryPage {
  id: string;
  image: string;
  title?: string;
  text?: string;
  isCover?: boolean;
}
interface StoryCarouselProps {
  pages: StoryPage[];
  title?: string;
}
export const StoryCarousel: React.FC<StoryCarouselProps> = ({
  pages,
  title
}) => {
  return <div className="w-full max-w-md mx-auto">
      <Carousel className="w-full">
        <CarouselContent>
          {pages.map((page, index) => <CarouselItem key={page.id}>
              <div className="p-1">
                <Card className="overflow-hidden shadow-card">
                  <CardContent className="p-0">
                    <div className="aspect-[4/5] relative">
                      <img src={page.image} alt={page.isCover ? `Cover: ${page.title}` : `Page ${index + 1}`} className="w-full h-full object-cover" />
                      {page.isCover && page.title && <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-4">
                          <h3 className="text-white text-lg font-bold text-center">
                            {page.title}
                          </h3>
                        </div>}
                      {!page.isCover && page.text && <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-3">
                          <p className="text-white text-sm text-center line-clamp-3">
                            {page.text}
                          </p>
                        </div>}
                    </div>
                  </CardContent>
                </Card>
              </div>
            </CarouselItem>)}
        </CarouselContent>
        <CarouselPrevious className="left-2" />
        <CarouselNext className="right-2" />
      </Carousel>
      {title}
    </div>;
};