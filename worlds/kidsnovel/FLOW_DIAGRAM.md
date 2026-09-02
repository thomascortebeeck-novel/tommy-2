# Edge Functions and Triggers Flow Diagram

<lov-mermaid>
graph TD
    %% User Actions
    A[User Creates Story] --> B[2a-create-story]
    B --> C[Stories Table Updated]
    C --> D[handle_story_status_transitions Trigger]
    D --> E[story_status: content_generating]
    
    %% Claude Processing (Polling)
    E --> F[2b-claude-webhook - Polls every few seconds]
    F --> G[Claude API Call]
    G --> H[Claude Response Stored]
    H --> I[Trigger: story_status → content_ready]
    I --> J[cover_generation_status: generating]
    
    %% Cover Generation
    J --> K[notify_cover_generation Trigger]
    K --> L[2c-generate-cover-image]
    L --> M[FAL.ai API Call]
    M --> N[2d-fal-webhook]
    N --> O[Cover Image Stored]
    O --> P[story_status → awaiting_approval]
    
    %% User Approval
    P --> Q[User Approves Story]
    Q --> R[story_status: approved]
    R --> S[character_generation_status: generating]
    R --> T[outline_status: generating]
    
    %% Character Generation
    S --> U[notify_character_generation Trigger]
    U --> V[3b-generate-character-images]
    V --> W[FAL.ai API Call for Characters]
    W --> X[3a-character-webhook]
    X --> Y[Character Images Stored]
    Y --> Z[image_status: completed]
    
    %% Outline Generation  
    T --> AA[notify_outline_generation Trigger]
    AA --> BB[3a-generate-story-outline]
    BB --> CC[Claude API Call for Outline]
    CC --> DD[outline_status: completed]
    CC --> EE[pages_text_status: completed]
    
    %% Page Image Generation
    DD --> FF{Both pages_text_status AND all character image_status completed?}
    Z --> FF
    FF -->|Yes| GG[notify_page_image_generation Trigger]
    GG --> HH[page_images_status: generating]
    HH --> II[4d-generate-page-images]
    II --> JJ[FAL.ai API Call for Each Page]
    JJ --> KK[4e-page-image-webhook]
    KK --> LL[Page Images Stored]
    LL --> MM[page_images_status: completed]
    MM --> NN[story_status: completed]
    
    %% Character Creation Flow
    OO[User Creates Character] --> PP[1a-create-character]
    PP --> QQ[FAL.ai API Call]
    QQ --> RR[1b-webhook-create-character]
    RR --> SS[Character Image Stored]
    
    %% Payment Flow
    TT[User Buys Tokens] --> UU[create-checkout]
    UU --> VV[Stripe Checkout]
    VV --> WW[stripe-webhook]
    WW --> XX[Tokens Added to Account]

    %% Status Styles
    classDef userAction fill:#e1f5fe,stroke:#01579b,stroke-width:2px
    classDef edgeFunction fill:#f3e5f5,stroke:#4a148c,stroke-width:2px
    classDef webhook fill:#fff3e0,stroke:#e65100,stroke-width:2px
    classDef trigger fill:#e8f5e8,stroke:#1b5e20,stroke-width:2px
    classDef external fill:#ffebee,stroke:#c62828,stroke-width:2px
    
    class A,Q,OO,TT userAction
    class B,L,V,BB,II,PP,UU edgeFunction
    class F,N,X,KK,RR,WW webhook
    class D,K,U,AA,GG trigger
    class G,M,W,CC,JJ,QQ,VV external
</lov-mermaid>

## Essential Edge Functions by Category

### Core Story Workflow
1. **2a-create-story** - Creates story record and initiates Claude processing
2. **2b-claude-webhook** - Polls for stories needing Claude processing (no longer uses webhook)
3. **2c-generate-cover-image** - Generates story cover using FAL.ai
4. **2d-fal-webhook** - Handles FAL.ai completion for cover images
5. **3a-generate-story-outline** - Generates story outline and pages text
6. **3b-generate-character-images** - Generates character images for story
7. **3a-character-webhook** - Handles character image completion
8. **4d-generate-page-images** - Generates images for each story page
9. **4e-page-image-webhook** - Handles page image completion

### Character Workflow  
1. **1a-create-character** - Creates user character and calls FAL.ai
2. **1b-webhook-create-character** - Handles character image completion

### Business Functions
1. **create-checkout** - Creates Stripe checkout session
2. **stripe-webhook** - Handles payment completion and token addition

### Database Triggers
1. **handle_story_status_transitions** - Manages automatic status transitions
2. **notify_cover_generation** - Triggers cover image generation
3. **notify_character_generation** - Triggers character image generation  
4. **notify_outline_generation** - Triggers story outline generation
5. **notify_page_image_generation** - Triggers page image generation

## Key Observations

### About 2b-claude-webhook
**Question 5 Answer**: Yes, `2b-claude-webhook` is still needed! Even though `3a-generate-story-outline` doesn't use a webhook, the initial story content generation (step 2) still uses `2b-claude-webhook` which polls for stories in `content_generating` status and processes them with Claude API.

### Event-Driven Architecture
- Database triggers automatically call edge functions via HTTP POST
- Each function updates database status which triggers the next step
- No manual workflow orchestration needed - it's all database-driven
- FAL.ai always uses webhooks for async completion
- Sequential processing for page images to manage rate limits

### Status Flow
1. **pending** → **content_generating** → **content_ready** → **awaiting_approval**
2. **approved** → **characters_generating** + **outline_generating** (parallel)
3. When both complete → **page_images_generating** → **completed**