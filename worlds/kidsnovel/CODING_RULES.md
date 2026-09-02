# Coding Rules & Standards

This document outlines the coding patterns, architectural decisions, and standards for KidsNovel. **All code must follow these rules.**

## Core Architectural Principles

### 1. API-First Backend (Cloud Run Express)
- All business logic runs in the Cloud Run Express API (`backend/src/`)
- Frontend NEVER queries the database directly — all data flows through REST API endpoints
- API routes are organized by domain: `characters.ts`, `stories.ts`, `tokens.ts`, etc.

### 2. Firebase Auth for Authentication
- Frontend uses Firebase SDK for auth (email/password + Google OAuth)
- Backend verifies Firebase ID tokens via `firebase-admin` middleware
- Every authenticated API request includes `Authorization: Bearer <token>`
- `req.userId` is set by auth middleware and used in all queries

### 3. No Database Triggers for Workflow
- **NO `net.http_post()`** or database triggers calling external services
- Workflow orchestration is handled explicitly in Cloud Run handlers
- After updating DB state, the handler directly calls the next pipeline step
- Example: Story approval → handler calls `generateStoryOutline()` → which calls `generatePageImages()` → which calls `generateStoryPdf()`

### 4. Firestore for Realtime Only
- Firestore is used ONLY for realtime status updates (not as a data store)
- Collection: `story_status/{storyId}` with `{status, userId, updatedAt}`
- Backend writes status docs via Firebase Admin SDK
- Frontend subscribes via `onSnapshot` in `useRealtimeStories.tsx`

### 5. Transactional Token Operations
- All token debits MUST use `withTransaction()` with `FOR UPDATE` locks
- Never check balance and debit in separate queries (race condition)
- Pattern:
  ```typescript
  await withTransaction(async (client) => {
    const bal = await client.query('SELECT ... FOR UPDATE', [userId]);
    if (bal < required) return null;
    await client.query('INSERT INTO tokens_ledger ...', [...]);
    return { ok: true };
  });
  ```

## Backend Standards

### Route Handler Pattern
```typescript
router.get('/endpoint', requireAuth, async (req: Request, res: Response) => {
  try {
    const result = await query('SELECT ... WHERE user_id = $1', [req.userId]);
    res.json(result);
  } catch (error: any) {
    console.error('Error:', error);
    res.status(500).json({ error: 'Generic message here' }); // Never expose error.message for 5xx
  }
});
```

### Security Rules
- Every query MUST include `WHERE user_id = $1` with `req.userId` — authorization is enforced at the API layer
- Never return `error.message` for 500 errors — use generic messages
- Validate all user inputs (types, lengths, allowed values)
- Storage paths must start with `req.userId/` — reject `..` traversal
- Stripe checkout: only accept predefined price IDs, never client-supplied prices

### Database Query Standards
- Always use parameterized queries (`$1`, `$2`) — never string concatenation
- Use `query()` for multiple rows, `queryOne()` for single row
- Use `withTransaction()` for multi-step operations
- `user_id` columns are TEXT (Firebase UIDs), not UUID

### Error Response Format
```typescript
// 4xx — specific message OK
res.status(400).json({ error: 'Invalid token package' });

// 5xx — generic message only (log full error server-side)
console.error('Full error:', error);
res.status(500).json({ error: 'Internal server error' });
```

## Frontend Standards

### API Calls
```typescript
// Always use the API client, never raw fetch
import { api } from '@/integrations/api/client';

const data = await api.get('/api/stories');
const result = await api.post('/api/characters/generate', { character: {...} });
await api.delete(`/api/characters/${id}`);
```

### Auth Access
```typescript
import { useAuth } from '@/contexts/AuthContext';
const { user } = useAuth();
// Firebase User: user.uid (not user.id), user.email, user.displayName
```

### Mobile Compatibility (Capacitor)
- Use `Capacitor.isNativePlatform()` to detect mobile
- Google OAuth: `signInWithRedirect` on mobile, `signInWithPopup` on web
- External links (Stripe checkout): `Browser.open()` on mobile, `window.open()` on web
- Always use relative asset paths (vite `base: './'`)

### Component Standards
- Use TypeScript for all components
- Use shadcn/ui components from `src/components/ui/`
- Follow brand colors from CSS variables (see BRAND_GUIDELINES.md)
- Headings auto-use Schoolbell font (via CSS h1-h6 rule)
- Body text auto-uses Urbanist font

### Design Rules
- Background: warm yellow brand tint (`bg-background`)
- No white stripe sections — keep backgrounds consistent
- No gradient effects — use solid brand colors
- Cards: white (`bg-card`) with rounded corners and soft shadow
- Buttons: use variants (`default`, `hero`, `outline`, `destructive`)
- Responsive: mobile-first, test on 375px width

## Environment Variables

### Frontend (VITE_ prefix, baked at build time)
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`
- `VITE_API_URL` — Cloud Run API base URL

### Backend (runtime)
- `GOOGLE_CLOUD_PROJECT_ID`, `GCS_BUCKET_PREFIX`, `DATABASE_URL`
- `OPENROUTER_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `LINEAR_API_KEY`
- `FRONTEND_URL` — comma-separated allowed origins for CORS

## Deploy Process

```bash
# Frontend: build → deploy to Firebase Hosting
npm run build && firebase deploy --only hosting --project kidsnovel-6080e

# Backend: deploy source to Cloud Run (auto-builds Docker image)
cd backend && gcloud run deploy kidsnovel-api --source=. --region=europe-west1 --project=kidsnovel-6080e

# Mobile: build → sync → open IDE
npm run build && npx cap sync && npx cap open android
```

## Documentation Rules

- **Always update `CLAUDE.md`** when making architectural, API, or infrastructure changes
- **Always update `BRAND_GUIDELINES.md`** when changing colors, fonts, or design tokens
- **Always update this file** when adding new coding patterns or rules

---

### DO NOT:
- ❌ Query the database directly from the frontend
- ❌ Use database triggers for workflow orchestration
- ❌ Return internal error details in 500 responses
- ❌ Check token balance and debit in separate non-transactional queries
- ❌ Accept client-supplied prices for Stripe checkout
- ❌ Use `signInWithPopup` on native mobile (use redirect)
- ❌ Use gradients or white background stripes in the UI
- ❌ Hardcode API URLs — use environment variables

### ALWAYS DO:
- ✅ Use `api.get/post/patch/delete()` for all API calls
- ✅ Include `WHERE user_id = $1` in every data query
- ✅ Use `withTransaction()` for token operations
- ✅ Validate inputs before database operations
- ✅ Log errors server-side, return generic messages to client
- ✅ Test mobile compatibility with Capacitor
- ✅ Keep documentation up to date
