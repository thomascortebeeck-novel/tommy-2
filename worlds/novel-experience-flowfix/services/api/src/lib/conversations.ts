/**
 * NOVA-296: Conversations + messages data layer helpers.
 * All writes are append-only (hard rail §24.2) — no UPDATE/DELETE on messages.
 */
import { query } from "@novel/db";

export interface CreateConversationParams {
  userId: number;
  bookingId?: number;
  channel: "whatsapp" | "email" | "sms";
  windowExpiresAt?: Date | null;
}

export interface AppendMessageParams {
  conversationId: number;
  direction: "in" | "out";
  type: "text" | "template" | "interactive";
  payload: Record<string, unknown>;
  templateId?: string | null;
  buttonPayload?: string | null;
  providerRef?: string | null;
  status?: "pending" | "sent" | "delivered" | "read" | "failed";
}

export interface UpsertChannelPrefParams {
  userId: number;
  category: string;
  optedIn: boolean;
}

export async function createConversation(
  params: CreateConversationParams,
): Promise<number> {
  const result = await query<{ id: number }>(
    `INSERT INTO conversations (user_id, booking_id, channel, status, window_expires_at)
     VALUES ($1, $2, $3, 'active', $4)
     RETURNING id`,
    [params.userId, params.bookingId ?? null, params.channel, params.windowExpiresAt ?? null],
  );
  return result.rows[0]!.id;
}

export async function appendMessage(params: AppendMessageParams): Promise<number> {
  const result = await query<{ id: number }>(
    `INSERT INTO messages
       (conversation_id, direction, type, payload, template_id, button_payload, provider_ref, status)
     VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8)
     RETURNING id`,
    [
      params.conversationId,
      params.direction,
      params.type,
      JSON.stringify(params.payload),
      params.templateId ?? null,
      params.buttonPayload ?? null,
      params.providerRef ?? null,
      params.status ?? "pending",
    ],
  );
  return result.rows[0]!.id;
}

export async function upsertChannelPref(params: UpsertChannelPrefParams): Promise<void> {
  await query(
    `INSERT INTO user_channel_category_prefs (user_id, category, opted_in)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id, category) DO UPDATE
       SET opted_in   = EXCLUDED.opted_in,
           updated_at = now()`,
    [params.userId, params.category, params.optedIn],
  );
}

export async function getChannelPref(
  userId: number,
  category: string,
): Promise<boolean> {
  const result = await query<{ opted_in: boolean }>(
    `SELECT opted_in FROM user_channel_category_prefs WHERE user_id = $1 AND category = $2`,
    [userId, category],
  );
  // Default to opted-in when no explicit preference recorded
  return result.rows[0]?.opted_in ?? true;
}
