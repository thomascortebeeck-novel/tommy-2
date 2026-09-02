import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { TopBar } from '@/components/TopBar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { Camera, Upload, X, MessageSquare, HelpCircle, BookOpen } from 'lucide-react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { api } from '@/integrations/api/client';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '@/integrations/firebase/client';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';

const faqData = [
  {
    question: "How do I create a character?",
    answer: "To create a character, go to Characters page, click 'Create New Character', upload a photo, select the age and style, then click 'Create Character'. The AI will generate your character in your chosen style."
  },
  {
    question: "Why is my story generation taking so long?",
    answer: "Story generation typically takes 2-5 minutes depending on the complexity and number of pages. The AI needs to create the story text, generate images for each page, and compile everything together. You'll receive a notification when it's ready."
  },
  {
    question: "Can I edit my story after it's generated?",
    answer: "Currently, you cannot edit stories after generation. However, you can decline a story during the approval stage and regenerate it with different parameters or characters."
  },
  {
    question: "What image formats are supported for character creation?",
    answer: "We support JPG, PNG, and WEBP image formats. Images should be clear photos of faces and should be under 10MB in size for best results."
  },
  {
    question: "How do I download my story as PDF?",
    answer: "Once your story is complete, you'll see a 'Download PDF' button on the story card or in the story viewer. Click it to download a beautifully formatted PDF of your story."
  },
  {
    question: "What happens to my tokens when I create content?",
    answer: "Tokens are deducted when you successfully create characters or approve stories. If generation fails, your tokens are not charged. You can buy more tokens anytime from your profile page."
  }
];

interface StoryOption {
  id: string;
  title: string;
}

export const Support: React.FC = () => {
  const { user, loading } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [searchParams] = useSearchParams();

  // Pre-fill from URL params (?story_id=xxx&page_no=3)
  const urlStoryId = searchParams.get('story_id') || '';
  const urlPageNo = searchParams.get('page_no') || '';

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    priority: 'medium'
  });
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Story reference state
  const [storyId, setStoryId] = useState(urlStoryId);
  const [pageNo, setPageNo] = useState(urlPageNo);
  const [storyTitle, setStoryTitle] = useState('');
  const [userStories, setUserStories] = useState<StoryOption[]>([]);
  const [storiesLoaded, setStoriesLoaded] = useState(false);

  // Redirect to landing if not authenticated
  if (!loading && !user) {
    navigate('/');
    return null;
  }

  const location = useLocation();
  useEffect(() => {
    if (location.pathname !== '/app/support') {
      navigate('/app/home', { replace: true });
    }
  }, [location.pathname, navigate]);

  // Fetch story title when storyId is set from URL
  useEffect(() => {
    if (!urlStoryId) return;
    api.get<{ id: string; title: string }>(`/api/stories/${urlStoryId}`)
      .then(data => setStoryTitle(data?.title || urlStoryId))
      .catch(() => setStoryTitle(urlStoryId));
  }, [urlStoryId]);

  // Lazy-load user's stories when the selector is opened (no URL context)
  const loadUserStories = async () => {
    if (storiesLoaded) return;
    try {
      const data = await api.get<StoryOption[]>('/api/stories');
      setUserStories(Array.isArray(data) ? data.map((s: any) => ({ id: s.id, title: s.title || 'Untitled' })) : []);
    } catch {
      // best-effort
    } finally {
      setStoriesLoaded(true);
    }
  };

  const clearStoryRef = () => {
    setStoryId('');
    setPageNo('');
    setStoryTitle('');
  };

  const handleImageChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast({ title: "Error", description: "Please select an image file", variant: "destructive" });
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "Error", description: "File size must be less than 5MB", variant: "destructive" });
      return;
    }

    setSelectedImage(file);
    const reader = new FileReader();
    reader.onload = (e) => setImagePreview(e.target?.result as string);
    reader.readAsDataURL(file);
  };

  const removeImage = () => {
    setSelectedImage(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const uploadImage = async (): Promise<string | null> => {
    if (!selectedImage || !user) return null;
    const fileExt = selectedImage.name.split('.').pop();
    const fileName = `${user.uid}/${Date.now()}.${fileExt}`;
    const storageRef = ref(storage, `ticket-images/${fileName}`);
    await uploadBytes(storageRef, selectedImage, { contentType: selectedImage.type });
    return getDownloadURL(storageRef);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    if (!formData.title.trim() || !formData.description.trim()) {
      toast({ title: "Error", description: "Please fill in all required fields", variant: "destructive" });
      return;
    }

    setIsSubmitting(true);

    try {
      let imageUrl: string | null = null;
      if (selectedImage) imageUrl = await uploadImage();

      const ticket = await api.post<{ id: string }>('/api/tickets', {
        title: formData.title.trim(),
        description: formData.description.trim(),
        priority: formData.priority,
        image_url: imageUrl,
        story_id: storyId || undefined,
        page_no: pageNo ? parseInt(pageNo, 10) : undefined,
      });

      try {
        let linearDescription = formData.description.trim();
        if (storyId) {
          const pageLabel = pageNo ? ` — Page ${pageNo}` : '';
          linearDescription += `\n\nStory reference: story-${storyId}${pageLabel}`;
        }
        await api.post('/api/tickets/linear', {
          title: formData.title.trim(),
          description: linearDescription,
          priority: formData.priority,
          userEmail: user.email,
          userName: user.displayName || user.email?.split('@')[0],
          ticketId: ticket?.id,
          imageUrls: imageUrl ? [imageUrl] : [],
          story_id: storyId || undefined,
          page_no: pageNo ? parseInt(pageNo, 10) : undefined,
        });
      } catch (linearError) {
        console.error('Error creating Linear ticket:', linearError);
      }

      toast({ title: "Success", description: "Your request has been submitted successfully" });

      setFormData({ title: '', description: '', priority: 'medium' });
      removeImage();
      if (!urlStoryId) clearStoryRef();

    } catch (error) {
      console.error('Error creating ticket:', error);
      toast({ title: "Error", description: "Failed to submit request. Please try again.", variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <TopBar />

      <div className="container max-w-4xl mx-auto px-4 py-8 space-y-8">
        {/* Header */}
        <div className="text-center space-y-4">
          <h1 className="text-3xl font-bold flex items-center justify-center gap-2">
            <HelpCircle className="h-8 w-8 text-primary" />
            Support Center
          </h1>
          <p className="text-muted-foreground">
            Need help? Report a bug or ask a question and we'll get back to you soon.
          </p>
        </div>

        {/* Create New Request Form */}
        <div className="max-w-2xl mx-auto">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5" />
                Create New Request
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-6">

                {/* Story reference — pre-filled from URL or manually selected */}
                <div className="space-y-2">
                  <Label className="flex items-center gap-1.5">
                    <BookOpen className="h-4 w-4" />
                    Story reference <span className="text-muted-foreground font-normal">(optional)</span>
                  </Label>

                  {storyId ? (
                    // Show chip when a story is linked
                    <div className="flex items-center gap-2 rounded-md border bg-muted/50 px-3 py-2">
                      <BookOpen className="h-4 w-4 text-primary flex-shrink-0" />
                      <span className="text-sm flex-1 truncate">
                        {storyTitle || storyId}
                        {pageNo && <span className="text-muted-foreground"> — Page {pageNo}</span>}
                      </span>
                      {/* Only allow clearing if not locked from URL */}
                      {!urlStoryId && (
                        <button type="button" onClick={clearStoryRef} className="text-muted-foreground hover:text-foreground">
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ) : (
                    // Manual story selector
                    <Select
                      onOpenChange={(open) => { if (open) loadUserStories(); }}
                      onValueChange={(val) => {
                        setStoryId(val);
                        const found = userStories.find(s => s.id === val);
                        setStoryTitle(found?.title || val);
                        setPageNo('');
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select a story (optional)…" />
                      </SelectTrigger>
                      <SelectContent>
                        {userStories.map(s => (
                          <SelectItem key={s.id} value={s.id}>{s.title}</SelectItem>
                        ))}
                        {storiesLoaded && userStories.length === 0 && (
                          <div className="px-3 py-2 text-sm text-muted-foreground">No stories found</div>
                        )}
                      </SelectContent>
                    </Select>
                  )}

                  {/* Page number — editable when story is set but page not locked */}
                  {storyId && !urlPageNo && (
                    <div className="flex items-center gap-2">
                      <Label htmlFor="page_no" className="text-sm text-muted-foreground w-24 flex-shrink-0">Page number</Label>
                      <Input
                        id="page_no"
                        type="number"
                        min={1}
                        value={pageNo}
                        onChange={(e) => setPageNo(e.target.value)}
                        placeholder="e.g. 3"
                        className="w-24"
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="title">Title *</Label>
                  <Input
                    id="title"
                    value={formData.title}
                    onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
                    placeholder="Brief description of your issue"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="priority">Priority</Label>
                  <Select
                    value={formData.priority}
                    onValueChange={(value) => setFormData(prev => ({ ...prev, priority: value }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="description">Description *</Label>
                  <Textarea
                    id="description"
                    value={formData.description}
                    onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                    placeholder="Please provide detailed information about your issue or question..."
                    rows={5}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label>Screenshot (Optional)</Label>
                  <div className="space-y-4">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImageChange}
                      className="hidden"
                    />

                    {imagePreview ? (
                      <div className="relative">
                        <img
                          src={imagePreview}
                          alt="Preview"
                          className="w-full h-48 object-cover rounded-lg border"
                        />
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          className="absolute top-2 right-2"
                          onClick={removeImage}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full h-32 border-dashed"
                      >
                        <div className="text-center">
                          <Camera className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
                          <p>Click to upload screenshot</p>
                          <p className="text-sm text-muted-foreground">PNG, JPG up to 5MB</p>
                        </div>
                      </Button>
                    )}
                  </div>
                </div>

                <Button type="submit" className="w-full" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                      Submitting...
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4 mr-2" />
                      Submit Request
                    </>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* FAQ Section */}
        <div className="max-w-3xl mx-auto">
          <Card>
            <CardHeader>
              <CardTitle className="text-center">Frequently Asked Questions</CardTitle>
            </CardHeader>
            <CardContent>
              <Accordion type="single" collapsible className="w-full">
                {faqData.map((faq, index) => (
                  <AccordionItem key={index} value={`item-${index}`}>
                    <AccordionTrigger className="text-left">
                      {faq.question}
                    </AccordionTrigger>
                    <AccordionContent>
                      {faq.answer}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};
