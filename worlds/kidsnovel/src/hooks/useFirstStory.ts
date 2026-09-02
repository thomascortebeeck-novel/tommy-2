import { useState, useEffect } from 'react';
import { api } from '@/integrations/api/client';

interface StoryPage {
  id: string;
  image: string;
  title?: string;
  text?: string;
  isCover?: boolean;
}

interface FirstStoryData {
  title: string;
  pages: StoryPage[];
}

export const useFirstStory = () => {
  const [storyData, setStoryData] = useState<FirstStoryData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchFirstStory = async () => {
      try {
        const data = await api.get('/api/stories/public/first');

        if (!data?.story) {
          setStoryData(null);
          setLoading(false);
          return;
        }

        const story = data.story;
        const pages = data.pages || [];

        const formattedPages: StoryPage[] = [
          {
            id: 'cover',
            image: story.cover_url,
            title: story.title,
            isCover: true,
          },
        ];

        const firstPage = pages.find((p: any) => p.page_no === 1 && p.image_url);
        if (firstPage) {
          formattedPages.push({
            id: `page${firstPage.page_no}`,
            image: firstPage.image_url,
            text: firstPage.text,
          });
        }

        setStoryData({
          title: story.title || 'Sample Story',
          pages: formattedPages,
        });
      } catch (error) {
        console.error('Error fetching first story:', error);
        setStoryData(null);
      } finally {
        setLoading(false);
      }
    };

    fetchFirstStory();
  }, []);

  return { storyData, loading };
};
