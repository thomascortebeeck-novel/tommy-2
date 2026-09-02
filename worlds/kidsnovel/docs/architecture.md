# Architecture

## System Overview

```
Frontend (React SPA)
  ↓ REST API calls with Firebase ID token
Gateway (Cloud Run) — routes to 8 microservices
  ↓
┌─────────────────────────────────────────────────────────┐
│ 01-auth-profile   — auth, profile, tokens, admin        │
│ 02-characters     — character CRUD + AI generation       │
│ 03-story-preview  — story CRUD, preview, approve         │
│ 04-story-generation — story pipeline worker (NOT behind  │
│                       gateway — called by Cloud Tasks)    │
│ 05-payments       — Stripe checkout + webhooks           │
│ 06-support        — tickets + Linear                     │
│ 07-storage        — signed URL generation                │
└─────────────────────────────────────────────────────────┘
  ↓ pg queries
Cloud SQL PostgreSQL

Story Generation Flow:
  03-story-preview (PATCH /approve)
    → enqueueStoryGenerationJob() → Cloud Tasks queue (story-generation)
      → Cloud Tasks dispatches POST /jobs/story/generate/:id (OIDC-authed)
        → 04-story-generation runs pipeline synchronously (~47s for 5 pages)
          → Outline → Page Images → Finalize → PDF → Email

Firestore ← Cloud Run writes status docs
  ↓ onSnapshot
Frontend (realtime updates)

Firebase Auth ← Frontend (signUp, signIn, OAuth)
Firebase Storage ← Frontend (character photos, avatars)
Cloud Storage ← Backend (story images, covers, PDFs)
```

## Key Patterns

- **Cloud Tasks** for story generation — retries (3 attempts, exponential backoff), OIDC auth, dedup via deterministic task names
- No database triggers for workflow orchestration — Cloud Run handles pipeline steps explicitly
- Auth via Firebase ID tokens verified by backend middleware (OIDC tokens for Cloud Tasks worker)
- All data access filtered by `user_id` at API layer (no RLS)
- `user_id` columns are TEXT type (Firebase UIDs, not UUIDs)

## Database Tables (PostgreSQL 15)

Schema at `backend/schema.sql`.

| Table | Purpose |
|-------|---------|
| `profiles` | User profiles (`user_id` TEXT = Firebase UID) |
| `characters` | AI-generated character illustrations |
| `character_styles` | 8 art styles (Pixar, Disney, Anime, etc.) |
| `stories` | Story metadata + status pipeline |
| `story_pages` | Individual pages with text + image |
| `story_characters` | Junction table (characters in a story) |
| `tokens_ledger` | Token credit/debit log |
| `purchases` | Stripe payment records |
| `tickets` | Support tickets |

## Security Measures

- Token debits use database transactions with `FOR UPDATE` locks (no double-spending)
- Stripe checkout only accepts predefined price IDs (no client-supplied prices)
- Stripe webhook has idempotency check on `purchases.provider_ref`
- Storage upload paths validated (must start with user ID, no `..` traversal)
- Upload content types restricted to images only
- Rate limiting: 60 req/min general, 5 req/min on AI generation
- Error responses: generic messages for 5xx, specific for 4xx
- JSON body limit: 5MB

## Project Structure

```
kidsnovel-232100a0/
├── src/                          # Frontend React app
│   ├── integrations/
│   │   ├── firebase/client.ts    # Firebase SDK init
│   │   └── api/client.ts         # REST API client with auth token injection
│   ├── contexts/
│   │   ├── AuthContext.tsx        # Firebase Auth (email, Google OAuth, mobile redirect)
│   │   └── ThemeContext.tsx       # Light/dark theme
│   ├── hooks/
│   │   ├── useRealtimeStories.tsx # Firestore onSnapshot for live status
│   │   ├── useFirstStory.ts      # Landing page story
│   │   └── useCharacterStyles.ts # Art styles list
│   ├── utils/
│   │   ├── tokens.ts             # Token balance + debit via API
│   │   ├── characters.ts         # Character CRUD via API
│   │   └── tickets.ts            # Support tickets via API
│   ├── pages/
│   │   ├── Landing.tsx            # Public landing page
│   │   └── app/                   # Home, CharacterNew, StoryNew, StoryView, Profile, Support
│   └── components/
│       ├── ui/                    # shadcn/ui components
│       ├── TopBar.tsx             # Navigation with logo
│       ├── character/             # Character creation (StepWizard, UploadDropzone, etc.)
│       ├── story/                 # Story components (StoryProgressCard, StoryApprovalDialog)
│       └── auth/AuthModal.tsx     # Sign in/up modal
├── backend/
│   ├── gateway/                   # API gateway — routes by path prefix
│   ├── shared/                    # @kidsnovel/shared: db, auth, storage, slack, cost-tracking
│   ├── 01-auth-profile/ … 07-storage/
│   └── schema.sql                 # Database schema (idempotent)
├── ios/ android/                  # Capacitor mobile projects
├── .github/workflows/             # deploy-frontend.yml · deploy-backend.yml
└── docs/                          # architecture · api-reference · business-context · style-guide
```
