# KidsNovel - Product Requirements Document (PRD)

## Overview

**App Name:** KidsNovel  
**Tagline:** Create Magical Children's Books starring your Family  
**Platform:** Web Application (React/TypeScript) - Target: Dart/Flutter conversion for Dreamflow  
**Description:** An AI-powered platform that allows parents to create personalized children's storybooks featuring their family members as characters, with custom illustrations, audio narration, and PDF downloads.

---

## 1. Core Features

### 1.1 Character Creation
Transform photos of family members into illustrated story characters.

**Flow:**
1. **Upload Photo** - User uploads a clear face photo (JPG, PNG, WEBP, max 10MB)
2. **Enter Details** - Name (optional), Age (2-12), Gender (male/female)
3. **Select Art Style** - Choose from 8 illustration styles:
   - Pixar-like
   - Disney-like
   - 3D Cartoon
   - Anime
   - Comic
   - Cyberpunk
   - Epic Medieval
   - Realistic
4. **Confirm & Generate** - AI generates character illustration
5. **Approve/Reject** - User reviews and approves (costs 1 token) or rejects (free)

### 1.2 Story Creation
Create personalized stories using created characters.

**Flow:**
1. **Select Characters** - Choose characters (must share same art style)
2. **Choose Main Character(s)** - Select protagonist(s) from chosen characters
3. **Story Settings** - Language (EN, NL, FR, DE, ES), Target Age (2-8 years)
4. **Content Selection** - Either:
   - **Theme + Interest**: Pre-defined themes (adventure, fantasy, etc.) + interests (dinosaurs, space, etc.)
   - **Custom Prompt**: Free-form story description (min 10 characters)
5. **Confirm** - Review selections, set page count (default 5)
6. **Preview Generation** - AI generates story preview (1 token)
7. **Approve Story** - Review title, summary, cover image
8. **Full Generation** - AI generates all pages with text and illustrations (1 token per page)

### 1.3 Story Viewing
Read and interact with completed stories.

**Features:**
- Page-by-page navigation
- Audio playback per page (coming soon)
- Video playback option (coming soon)
- PDF download of complete story
- Progress indicators

### 1.4 Token System
Virtual currency for content generation.

**Token Costs:**
- Character generation: 1 token
- Story preview: 1 token  
- Story page: 1 token per page

**Token Packages (EUR):**
- 10 tokens: €4.99 (€0.50/token)
- 25 tokens: €9.99 (€0.40/token) - Most Popular
- 50 tokens: €17.49 (€0.35/token)

**Free Tokens:** New users receive free tokens on signup

---

## 2. Screens & Navigation

### 2.1 Public Screens (Unauthenticated)

#### Landing Page (`/`)
- Hero section with value proposition
- Example story carousel
- "How it works" 3-step animation
- Feature cards (6 features)
- Video explainer section
- Testimonials (3 cards)
- Pricing section with token packages
- FAQ accordion
- Footer with social links
- CTA buttons → Auth Modal

### 2.2 Authentication

#### Auth Modal (Dialog)
- **Sign In Tab**: Email/password login
- **Sign Up Tab**: Email/password registration
- Password reset flow via email
- Redirect to `/app/home` on success

#### Password Reset (`/auth/password-reset`)
- New password form
- Confirmation feedback

### 2.3 App Screens (Authenticated)

#### Home Dashboard (`/app/home`)
- Top navigation bar with logo, token badge, user menu
- Welcome section with CTA buttons
- **Stories Rail**: Horizontal scroll of user's stories
  - Story progress cards showing status
  - Add new story card
- **Characters Rail**: Horizontal scroll of user's characters
  - Character cards with images
  - Add new character card
- Quick actions section (Buy tokens, Manage profile)

#### Character Creation (`/app/characters/new`)
Step wizard with 4 steps:
1. Upload photo
2. Enter details (name, age, gender)
3. Select art style
4. Confirm & create

#### Story Creation (`/app/stories/new`)
Step wizard with 5 steps:
1. Select characters
2. Choose main character(s)
3. Story settings (language, age)
4. Content selection (theme or custom)
5. Confirm & preview

#### Story Viewer (`/app/stories/:storyId`)
- Story title header
- Page count indicator
- PDF download button (when ready)
- Full-width image/video display
- Audio playback controls
- Story text
- Previous/Next navigation

#### Profile (`/app/profile`)
- Avatar upload
- Name fields (first, last)
- Gender selection
- Email display (read-only)
- Purchase history (horizontal scroll)
- Language preference
- Theme toggle (light/dark)
- Password change
- Support links
- Logout button

#### Support (`/app/support`)
- Support ticket submission
- FAQ section

### 2.4 Dialogs & Modals

#### Purchase Modal
- Token package selection
- Stripe checkout integration
- Success/failure feedback

#### Story Approval Dialog
- Cover image preview
- Title and summary display
- Page count selector
- Video option toggle (coming soon)
- Token cost calculation
- Balance check with "Buy tokens" fallback
- Approve/Decline buttons

#### Character Approval Dialog
- Generated character preview
- Character name display
- Approve/Reject buttons

#### Start Story Dialog
- Quick story creation from character card
- Character info display
- Navigate to story creation

#### Delete Confirmation Dialog
- Used for characters and stories
- Confirmation message
- Cancel/Delete buttons

---

## 3. Data Models

### 3.1 Users & Profiles

```
profiles {
  user_id: UUID (PK, FK → auth.users)
  first_name: string
  last_name: string
  avatar_url: string
  locale: string (en, nl, fr, de, es)
  gender: string
  theme_mode: string
  free_token_granted: boolean
  marketing_consent: boolean
  terms_accepted: boolean
  created_at: timestamp
  updated_at: timestamp
}
```

### 3.2 Characters

```
characters {
  id: UUID (PK)
  user_id: UUID (FK)
  name: string
  style_id: string (FK → character_styles)
  target_age: number
  gender: string
  source: string ('user' | 'ai')
  source_image_url: string
  render_url: string
  status: string ('pending' | 'generating' | 'ready' | 'completed' | 'failed')
  error_message: string
  job_id: string
  request_id: string
  created_at: timestamp
  updated_at: timestamp
  completed_at: timestamp
}

character_styles {
  id: string (PK)
  name: string
  image_url: string
  created_at: timestamp
}
```

### 3.3 Stories

```
stories {
  id: UUID (PK)
  user_id: UUID (FK)
  title: string
  summary: string
  story_long_summary: string
  cover_url: string
  cover_image_prompt: string
  language: string
  child_age: number
  theme: string
  interest: string
  custom_prompt: string
  pages_planned: number
  with_video: boolean
  story_status: enum (
    'pending', 'awaiting_approval', 'approved',
    'content_generating', 'content_ready',
    'characters_generating', 'characters_ready',
    'cover_generating', 'cover_ready',
    'pages_generating', 'pages_ready',
    'completed', 'error'
  )
  story_preview_status: string
  story_outline: JSON
  story_outline_raw: string
  character_visual_guide: JSON
  pdf_url: string
  pdf_generation_status: enum ('pending' | 'generating' | 'completed' | 'failed')
  pdf_generated_at: timestamp
  is_public: boolean
  shared_at: timestamp
  last_error_message: string
  created_at: timestamp
  updated_at: timestamp
}

story_characters {
  id: UUID (PK)
  story_id: UUID (FK → stories)
  character_id: UUID (FK → characters)
  role: string ('main' | 'supporting')
  name: string
  description: string
  age: number
  gender: string
  style: string
  source: string
  image_url: string
  created_at: timestamp
}

story_pages {
  id: UUID (PK)
  story_id: UUID (FK → stories)
  page_no: number
  text: string
  image_url: string
  image_prompt: JSON
  image_prompt_text: string
  audio_url: string
  video_url: string
  status: string
  characters: JSON
  character_ids: string[]
  character_visual_details: string
  error_count: number
  last_error_at: timestamp
  last_error_message: string
  created_at: timestamp
  updated_at: timestamp
}
```

### 3.4 Tokens & Purchases

```
tokens_ledger {
  id: UUID (PK)
  user_id: UUID (FK)
  change: number (positive = credit, negative = debit)
  balance_after: number
  reason: string ('signup_bonus' | 'purchase' | 'character_approved' | 'story_approved' | 'story_page')
  ref_type: string ('character' | 'story' | 'purchase')
  ref_id: UUID
  created_at: timestamp
}

purchases {
  id: UUID (PK)
  user_id: UUID (FK)
  amount_cents: number
  tokens: number
  provider: string ('stripe')
  provider_ref: string
  status: string ('pending' | 'completed' | 'failed')
  created_at: timestamp
}
```

### 3.5 Support

```
tickets {
  id: UUID (PK)
  user_id: UUID (FK)
  title: string
  description: string
  priority: string
  status: string
  image_url: string
  created_at: timestamp
  updated_at: timestamp
}
```

---

## 4. API / Edge Functions

### 4.1 Character Functions

| Function | Description |
|----------|-------------|
| `1c-create-character-openrouter` | Create character using OpenRouter AI |
| `2b-webhook-create-character` | Handle character generation webhook |
| `3a-character-webhook` | Process character completion webhook |
| `3b-generate-character-images` | Generate character images via Fal.ai |

### 4.2 Story Functions

| Function | Description |
|----------|-------------|
| `2-story-preview` | Generate story preview (title, summary, cover) |
| `3a-generate-story-outline` | Generate full story outline with page content |
| `3b-generate-page-images` | Generate images for story pages via Fal.ai |
| `3-story-pages` | Process story pages generation |
| `generate-story-pdf` | Generate PDF from completed story |
| `download-story-pdf` | Serve PDF download |

### 4.3 Payment Functions

| Function | Description |
|----------|-------------|
| `create-checkout` | Create Stripe checkout session |
| `stripe-webhook` | Handle Stripe payment webhooks |

### 4.4 Other Functions

| Function | Description |
|----------|-------------|
| `create-linear-ticket` | Create support ticket in Linear |

---

## 5. Branding & Design System

### 5.1 Brand Colors (HSL)

```css
/* Primary CTA - Atomic Tangerine */
--primary: 21 100% 76%         /* #FFB085 */

/* Surface Highlight - Vanilla */
--vanilla: 48 95% 65%          /* Golden yellow */

/* Accent - Celadon */
--accent: 106 63% 76%          /* #B2E8A0 - Soft green */

/* Background */
--background: 0 0% 100%        /* White */

/* Text - Ink */
--foreground: 217 91% 10%      /* #0F172A - Dark navy */

/* Surface */
--surface: 223 23% 97%         /* #F6F7FB - Light gray */

/* Status Colors */
--success: 153 76% 39%         /* #10B981 */
--error: 349 89% 60%           /* #FB7185 */
--info: 199 89% 48%            /* #38BDF8 */
```

### 5.2 Dark Mode Colors

```css
--background: 222 47% 11%      /* Dark navy blue */
--card: 222 45% 15%            /* Medium dark blue */
--foreground: 210 40% 98%      /* Light text */
/* Primary colors remain same for brand consistency */
```

### 5.3 Typography

- **Headlines:** Fredoka One (playful, rounded)
- **Body:** Inter (clean, readable)

### 5.4 Design Tokens

```css
--radius: 1rem                  /* Rounded corners */
--shadow-soft: 0 4px 24px -4px  /* Subtle elevation */
--shadow-card: 0 8px 32px -8px  /* Card elevation */
--transition-smooth: 0.3s cubic-bezier(0.4, 0, 0.2, 1)
```

### 5.5 Component Variants

**Buttons:**
- `hero` - Primary gradient CTA
- `vanilla` - Secondary yellow accent
- `outline` - Bordered transparent
- `destructive` - Error/delete actions

**Cards:**
- Rounded corners (1rem)
- Subtle shadow on hover
- Fade-in animations

---

## 6. Technical Architecture

### 6.1 Frontend Stack
- React 18 + TypeScript
- Vite (build tool)
- React Router (navigation)
- TanStack Query (data fetching)
- Tailwind CSS (styling)
- shadcn/ui (component library)
- Framer Motion (animations)

### 6.2 Backend Stack
- Cloud SQL PostgreSQL 15 (database)
- Firebase Auth (authentication — email/password + Google OAuth)
- Cloud Storage (file uploads, 6 buckets)
- Cloud Run (8 Express.js microservices behind an API gateway)
- Cloud Tasks (story generation queue with retries + OIDC auth)
- Firestore (realtime status updates only)
- Stripe (payments)

### 6.3 AI Services
- **OpenRouter** — routes all AI calls
- **Claude Sonnet 4** — story text and character descriptions
- **Gemini 2.5 Flash Image** — character and page illustrations

### 6.4 Key Patterns

**Workflow Orchestration:**
- Cloud Tasks dispatches story generation as a durable, retryable HTTP call (3 attempts, 10s→300s exponential backoff)
- Status transitions and pipeline steps run in Cloud Run microservices, not database triggers
- Webhook-based async processing for Stripe payments

**Real-time Updates:**
- Firestore `story_status/{storyId}` documents updated by the backend
- Frontend subscribes via `onSnapshot` for live progress UI

---

## 7. User Flows

### 7.1 New User Journey
1. Land on homepage
2. Click "Create Free Character"
3. Sign up with email
4. Receive free tokens
5. Upload photo → Create character
6. Create first story with character
7. Review and approve story
8. Download PDF

### 7.2 Returning User Journey
1. Sign in
2. View dashboard with existing content
3. Continue in-progress stories
4. Create new content
5. Purchase more tokens as needed

### 7.3 Story Generation Pipeline
```
User Input → Story Preview (awaiting_approval)
     ↓
User Approves → Story Status: approved
     ↓
DB Trigger → Generate Outline (content_generating → content_ready)
     ↓
DB Trigger → Generate Character Visuals (characters_generating → characters_ready)
     ↓
DB Trigger → Generate Cover (cover_generating → cover_ready)
     ↓
DB Trigger → Generate Pages (pages_generating → pages_ready)
     ↓
All Complete → Status: completed
     ↓
Generate PDF → pdf_generation_status: completed
```

---

## 8. Localization

### 8.1 Supported Languages
- English (en)
- Dutch (nl)
- French (fr)
- German (de)
- Spanish (es)

### 8.2 Localized Content
- Story text generation
- UI labels (future)
- Email notifications (future)

---

## 9. Security & Privacy

### 9.1 Authentication
- Email/password authentication
- Secure password reset via email
- Session management

### 9.2 Data Protection
- Row Level Security (RLS) on all tables
- Users can only access own data
- Secure file uploads with signed URLs

### 9.3 Payment Security
- Stripe handles all payment data
- No credit card info stored locally

---

## 10. Future Features (Roadmap)

- [ ] Audio narration per page
- [ ] Video story versions
- [ ] Voice cloning (upload own voice)
- [ ] Social sharing
- [ ] Story collaboration
- [ ] Print-on-demand integration
- [ ] Mobile apps (iOS/Android)
- [ ] Subscription plans

---

## 11. Assets Required

### 11.1 Images
- Style example images (8 styles)
- Sample story pages
- Hero images
- Placeholder images

### 11.2 Icons
- Golden token/coin icon
- Lucide icons throughout

### 11.3 Fonts
- Fredoka One (Google Fonts)
- Inter (Google Fonts)

---

## 12. Testing Considerations

### 12.1 Critical Paths
- User registration and login
- Character creation flow
- Story creation and approval
- Token purchase via Stripe
- PDF generation and download

### 12.2 Edge Cases
- Insufficient token balance
- Image upload failures
- AI generation failures
- Payment failures
- Network interruptions

---

*Document Version: 1.0*  
*Last Updated: December 2024*  
*For Dreamflow (Dart/Flutter) Conversion*
