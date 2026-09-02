# KidsNovel — Infrastructure & Technical Documentation

> **Google Cloud / Firebase Architecture**  
> Last Updated: April 2026

---

## 1. App Overview & Goal

| Field | Value |
|-------|-------|
| **App Name** | KidsNovel |
| **Tagline** | Create Magical Children's Books starring your Family |
| **Target Audience** | Parents creating personalized children's storybooks |
| **Description** | AI-powered platform that transforms family photos into illustrated story characters, then generates personalized children's books with custom illustrations and PDF downloads. |

---

## 2. Tech Stack

### Frontend
| Technology | Version | Purpose |
|------------|---------|---------|
| React | 18 | UI framework |
| TypeScript | 5 | Type safety |
| Vite | 5 | Build tool |
| Tailwind CSS | 3 | Styling |
| shadcn/ui | latest | Component library |
| React Router | 6 | Navigation |
| TanStack React Query | 5 | Data fetching & caching |
| Firebase SDK | 11 | Auth, Firestore realtime, Storage |
| Framer Motion | — | Animations (landing page) |
| Lucide React | 0.462 | Icons |

### Backend (Google Cloud)
| Service | Purpose |
|---------|---------|
| Firebase Auth | Email/password + Google OAuth authentication |
| Cloud SQL PostgreSQL | Relational database (same schema as before) |
| Cloud Run | 8 Express.js microservices behind an API gateway |
| Cloud Tasks | Queue-based story generation with retries + OIDC auth |
| Cloud Storage | File storage (images, PDFs) |
| Firestore | Realtime status updates only |

### External Services
| Service | Purpose |
|---------|---------|
| OpenRouter API | Story text generation (Claude Sonnet 4) + Image generation (Gemini 2.5 Flash) |
| Stripe | Payment processing |
| Linear | Support ticket management |

---

## 3. Architecture Overview

### API-First Architecture
- Frontend communicates with Cloud Run Express API via REST
- All database queries go through the API layer (no direct DB access from frontend)
- Firebase Auth ID tokens authenticate all API requests
- API middleware verifies tokens and attaches userId

### Workflow Orchestration
- **NO database triggers** for workflow orchestration
- **Cloud Tasks** dispatches story generation as a durable, retryable HTTP call
- 03-story-preview enqueues jobs → Cloud Tasks dispatches with OIDC → 04-story-generation runs pipeline synchronously
- Retry policy: 3 attempts, exponential backoff (10s → 300s cap)
- Deduplication via deterministic task names (`story-<storyId>`)
- Firestore documents updated at each step for realtime frontend updates

### Microservices Gateway
- Gateway (`backend/gateway/`) routes by path prefix to 8 Cloud Run services
- 04-story-generation is NOT behind the gateway — only called by Cloud Tasks (OIDC-protected)
- Service account `kidsnovel-tasks-invoker` used for OIDC token signing

### Realtime via Firestore
- `story_status/{storyId}` collection tracks live generation progress
- Frontend subscribes via Firestore `onSnapshot`
- Backend updates status documents via Firebase Admin SDK

---

## 4. Cloud Run API Endpoints

### Authentication
| Method | Endpoint | Purpose |
|--------|----------|---------|
| POST | `/api/profile/create` | Create profile for new user |
| PUT | `/api/profile` | Update profile |
| GET | `/api/profile` | Get current user profile |
| POST | `/api/tokens/grant-free` | Grant welcome bonus token |

### Characters
| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/characters` | List user's characters |
| POST | `/api/characters/generate` | Generate character via OpenRouter/Gemini |
| DELETE | `/api/characters/:id` | Delete character |
| GET | `/api/characters/styles` | List available art styles |

### Stories
| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/stories` | List user's stories |
| GET | `/api/stories/:id` | Get single story |
| GET | `/api/stories/:id/pages` | Get story pages |
| POST | `/api/stories/preview` | Generate story preview (text + chars + cover) |
| PATCH | `/api/stories/:id/approve` | Approve story → triggers generation pipeline |
| PATCH | `/api/stories/:id` | Update story fields |
| DELETE | `/api/stories/:id` | Delete story |
| GET | `/api/stories/:id/pdf` | Download story PDF |
| GET | `/api/stories/public/first` | Get first public story (landing page) |

### Tokens & Payments
| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/tokens/balance` | Get token balance |
| POST | `/api/tokens/debit` | Debit tokens |
| POST | `/api/checkout/create` | Create Stripe checkout session |
| POST | `/api/webhooks/stripe` | Handle Stripe payment webhooks |
| GET | `/api/purchases` | List purchase history |

### Support
| Method | Endpoint | Purpose |
|--------|----------|---------|
| POST | `/api/tickets` | Create support ticket |
| GET | `/api/tickets` | List user's tickets |
| POST | `/api/tickets/linear` | Create Linear issue |

### Storage
| Method | Endpoint | Purpose |
|--------|----------|---------|
| POST | `/api/storage/upload-url` | Get signed upload URL |
| POST | `/api/storage/signed-url` | Get signed download URL |

---

## 5. Story Generation Pipeline

### Phase 1: Story Preview (03-story-preview, synchronous)
```
Frontend: POST /api/stories/preview
  → 03-story-preview: check tokens → create story shell
  → Generate text via OpenRouter (Claude Sonnet 4)
  → Generate character images via OpenRouter (Gemini 2.5 Flash)
  → Generate cover image
  → Debit 1 token (advisory lock for concurrency safety)
  → Update Firestore status → 'awaiting_approval'
```

### Phase 2: Story Generation (Cloud Tasks → 04-story-generation, async with retries)
```
Frontend: PATCH /api/stories/:id/approve
  → 03-story-preview: debit tokens → update status → 'approved'
  → enqueueStoryGenerationJob(storyId, userId)
    → Cloud Tasks queue: story-generation (europe-west1)
      → Deterministic task name: story-<storyId> (prevents duplicate runs)
      → OIDC token signed by kidsnovel-tasks-invoker service account
      → Retry: 3 attempts, exponential backoff (10s → 300s cap)

Cloud Tasks dispatches:
  POST /jobs/story/generate/:id → 04-story-generation (OIDC-verified)
    → requireOidcToken() middleware verifies signature, audience, email
    → runStoryGenerationPipeline() [synchronous within request, ~47s for 5 pages]
      → Outline: Claude Sonnet 4 via OpenRouter
      → Page Images: Gemini 2.5 Flash in parallel
      → Finalize: story_status = 'completed'
      → PDF: jsPDF generation on-the-fly
      → Email: completion notification via Resend
    → 200 OK → Cloud Tasks marks task complete
    → 5xx → Cloud Tasks retries with backoff
    → 4xx → Cloud Tasks marks failed (no retry)
```

### Cloud Tasks Queue Configuration
| Setting | Value |
|---------|-------|
| Queue name | `story-generation` |
| Region | `europe-west1` |
| Max dispatches/sec | 5 |
| Max concurrent | 10 |
| Max attempts | 3 |
| Min backoff | 10s |
| Max backoff | 300s |
| Service account | `kidsnovel-tasks-invoker@kidsnovel-6080e.iam.gserviceaccount.com` |
| GCP Console | `console.cloud.google.com/cloudtasks/queue/europe-west1/story-generation` |

---

## 6. Database Schema

PostgreSQL 15 hosted on Cloud SQL. Schema lives in `backend/schema.sql` (idempotent).
Key tables: `stories`, `story_pages`, `story_characters`, `characters`, `character_styles`, `profiles`, `tokens_ledger`, `purchases`, `tickets`

### Authorization & Orchestration
- **No row-level security** — authorization enforced at the API middleware layer (`WHERE user_id = $req.userId` on every query)
- **No database triggers for workflow** — orchestration runs in Cloud Run (status transitions, image generation, PDF rendering)
- **SQL functions in use**: `get_token_balance()`, `grant_free_token()`, `enforce_story_style_lock()`

---

## 7. Storage Buckets (Cloud Storage)

| Bucket | Public | Purpose |
|--------|--------|---------|
| `kidsnovel-characters` | Yes | Character source photos & rendered images |
| `kidsnovel-story-covers` | Yes | Story cover images |
| `kidsnovel-story-images` | Yes | Story page images |
| `kidsnovel-profile-images` | Yes | User avatars |
| `kidsnovel-pdfs` | No | Generated story PDFs |
| `kidsnovel-ticket-images` | No | Support ticket screenshots |

---

## 8. Environment Variables

### Backend (Cloud Run)
| Variable | Purpose |
|----------|---------|
| `GOOGLE_CLOUD_PROJECT_ID` | GCP project ID |
| `GCS_BUCKET_PREFIX` | Storage bucket prefix (default: `kidsnovel`) |
| `DATABASE_URL` | Cloud SQL PostgreSQL connection string |
| `OPENROUTER_API_KEY` | OpenRouter API key |
| `STRIPE_SECRET_KEY` | Stripe secret key |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret |
| `LINEAR_API_KEY` | Linear API key |
| `FRONTEND_URL` | Frontend origin for CORS |

### Frontend (Vite)
| Variable | Purpose |
|----------|---------|
| `VITE_FIREBASE_API_KEY` | Firebase API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase Auth domain |
| `VITE_FIREBASE_PROJECT_ID` | Firebase project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | Firebase Storage bucket |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase messaging sender ID |
| `VITE_FIREBASE_APP_ID` | Firebase app ID |
| `VITE_API_URL` | Cloud Run API base URL |

---

## 9. Security

### Authentication
- Firebase Auth handles user management (email/password + Google OAuth)
- Firebase ID tokens sent as `Authorization: Bearer <token>` headers
- Backend verifies tokens via Firebase Admin SDK

### Authorization
- API middleware extracts `userId` from verified token
- Every query includes `WHERE user_id = $authenticatedUserId`
- No direct database access from frontend

### Firestore Security Rules
```
match /story_status/{storyId} {
  allow read: if request.auth.uid == resource.data.userId;
  allow write: if false; // Only backend writes
}
```

---

## 10. Token Economy

### Token Costs
| Action | Cost |
|--------|------|
| Character generation (approve) | 1 token |
| Story preview generation | 1 token |
| Story page generation | 1 token per page |

### Token Packages (EUR)
| Package | Price |
|---------|-------|
| 10 tokens | €4.99 |
| 25 tokens | €9.99 |
| 50 tokens | €17.49 |

---

*Document Version: 3.0 — Google Cloud/Firebase Architecture*  
*Generated: April 2026*
