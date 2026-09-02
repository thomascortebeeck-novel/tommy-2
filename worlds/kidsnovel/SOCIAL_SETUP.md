# Social Media Publishing — Setup Guide

This document explains how to wire KidsNovel's admin social publishing tool to
Instagram and TikTok. The code is already deployed; you just need to create
the developer apps, grant the required scopes, and drop the credentials into
Cloud Run env vars.

---

## 1. Instagram / Meta

### 1.1 Create the Meta Developer app

1. Go to https://developers.facebook.com/apps/ and click **Create App**.
2. Choose **"Business"** as the app type.
3. Name it `KidsNovel` and use `thomas.cortebeeck@kids-novel.com` as the admin.

### 1.2 Add products

From the app dashboard, add the following products:
- **Facebook Login for Business** (provides the OAuth flow)
- **Instagram Graph API** (provides content publishing endpoints)

### 1.3 Configure OAuth redirect URI

Under **Facebook Login for Business → Settings**, add this **Valid OAuth
Redirect URI** (replace with your actual gateway URL if different):

```
https://kidsnovel-gateway-633811229890.europe-west1.run.app/api/admin/social/connect/instagram/callback
```

### 1.4 Prepare the Instagram Business account

1. Make sure your Instagram account is **Business** (not personal or
   creator — creator accounts can't use content publishing via API).
2. Link the Instagram account to a **Facebook Page** that your developer
   account manages.
3. In the Page's settings, complete **Page Publishing Authorization (PPA)**
   if prompted.

### 1.5 Request the permissions (App Review)

The following permissions require Meta App Review before you can publish
to accounts other than your own test account:

- `instagram_basic`
- `instagram_content_publish`
- `pages_show_list`
- `pages_read_engagement`
- `pages_manage_posts`
- `business_management`

Submit a review request with a clear description of the feature, a demo
video, and screenshots of the admin UI. Expect 1–4 weeks turnaround.

### 1.6 Set env vars on Cloud Run

For the `kidsnovel-01-auth-profile` service (prod **and** dev) set:

```bash
META_CLIENT_ID=<your-app-id>
META_CLIENT_SECRET=<your-app-secret>
```

```bash
gcloud run services update kidsnovel-01-auth-profile \
  --region=europe-west1 --project=kidsnovel-6080e \
  --update-env-vars=META_CLIENT_ID=xxxx,META_CLIENT_SECRET=yyyy
```

---

## 2. TikTok

### 2.1 Create the TikTok developer account

1. Go to https://developers.tiktok.com and sign in with your TikTok
   business account (use `thomas.cortebeeck@kids-novel.com`).
2. Complete the **developer verification** form (~5–10 business days).

### 2.2 Create an app

1. From the TikTok developer portal, click **Manage apps → Create an app**.
2. Fill in app name `KidsNovel`, category `Content`, description matching
   your use case.

### 2.3 Add the Content Posting API product

Request access to the **Content Posting API**. Start with the **Upload to
Inbox** scope — it requires a lighter review than Direct Post:

- `video.upload`
- `user.info.basic`

Later, upgrade to `video.publish` for full Direct Post once your use case
is approved.

### 2.4 Configure the redirect URI

Add this as an authorised redirect URI in the app settings:

```
https://kidsnovel-gateway-633811229890.europe-west1.run.app/api/admin/social/connect/tiktok/callback
```

### 2.5 Set env vars on Cloud Run

```bash
TIKTOK_CLIENT_KEY=<your-client-key>
TIKTOK_CLIENT_SECRET=<your-client-secret>
```

```bash
gcloud run services update kidsnovel-01-auth-profile \
  --region=europe-west1 --project=kidsnovel-6080e \
  --update-env-vars=TIKTOK_CLIENT_KEY=xxxx,TIKTOK_CLIENT_SECRET=yyyy
```

---

## 3. Extra env vars (recommended)

These affect OAuth redirects — set them so the flow doesn't depend on
request headers:

```bash
PUBLIC_API_BASE=https://kidsnovel-gateway-633811229890.europe-west1.run.app
ADMIN_RETURN_URL=https://kidsnovel.com/admin/dashboard
```

For the scheduled-post cron trigger, set a shared secret:

```bash
CRON_SECRET=<long-random-string>
```

---

## 4. Cloud Scheduler job for auto-publishing

Once env vars are in place, create a Cloud Scheduler job that hits the cron
endpoint every 5 minutes:

```bash
gcloud scheduler jobs create http social-publish-cron \
  --location=europe-west1 \
  --schedule="*/5 * * * *" \
  --uri="https://kidsnovel-gateway-633811229890.europe-west1.run.app/api/admin/social/cron/publish-scheduled" \
  --http-method=POST \
  --headers="X-Cron-Secret=<same-as-CRON_SECRET>" \
  --attempt-deadline=300s \
  --project=kidsnovel-6080e
```

Scheduled posts with `scheduled_at <= NOW()` will be picked up and
dispatched to Instagram + TikTok automatically.

---

## 5. Testing the flow

1. Redeploy `kidsnovel-01-auth-profile` after setting env vars.
2. Open https://kidsnovel.com/admin/dashboard → **Social** tab.
3. You should see the **Connected accounts** card. If the env vars are
   set, the "Connect" buttons should be enabled.
4. Click **Connect Instagram** — it will open a new tab, walk you through
   the Meta OAuth flow, and redirect back with `?connected=instagram`.
5. Do the same for TikTok.
6. Create a post, schedule it 2 minutes in the future, and wait for the
   cron job to pick it up. The post status should move to `published`
   with per-platform results.

---

## Troubleshooting

**"META_CLIENT_ID not configured"** — the Cloud Run service doesn't have
the env var yet. Run `gcloud run services describe kidsnovel-01-auth-profile
--region=europe-west1 --project=kidsnovel-6080e` and confirm the env vars.

**"Instagram Business account not linked to this Page"** — in Facebook,
go to the Page's settings → Linked accounts → connect your IG account.

**TikTok "Upload to Inbox" returns the video in draft, not published** —
that's expected. Direct Post requires the `video.publish` scope (extended
review). Open the TikTok app to finalise the post.

**"X-Cron-Secret not matching"** — make sure the Cloud Scheduler job and
the Cloud Run env var use the same string.
