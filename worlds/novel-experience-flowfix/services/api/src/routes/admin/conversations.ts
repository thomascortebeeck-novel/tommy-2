/**
 * Admin conversations: one thread per couple — automatic outbound
 * (whatsapp_messages) merged with inbound replies — plus the admin-triggered
 * ad-hoc send (hard rail §15: free-form only inside the 24h service window,
 * templates otherwise; governed by assertAdminActionAllowed).
 */
import type { IRouter } from "express";
import { query } from "@novel/db";
import { assertAdminActionAllowed } from "@novel/shared";

export function registerConversationRoutes(router: IRouter): void {
  // GET /admin/conversations — one thread per couple: automatic outbound
  // (whatsapp_messages — confirmations, day-of sequence, game flows) MERGED
  // with inbound replies. The confirmed message is the moment the conversation
  // starts, so outbound-only threads appear here too.
  router.get("/conversations", async (_req, res, next) => {
    try {
      const [outbound, inbound] = await Promise.all([
        query<{
          user_id: number;
          first_name: string | null;
          last_name: string | null;
          phone: string | null;
          outbound_count: number;
          last_out_at: string | null;
          last_out_body: string | null;
        }>(
          `SELECT wm.user_id, u.first_name, u.last_name, u.phone,
                  count(*)::int AS outbound_count,
                  max(COALESCE(wm.sent_at, wm.scheduled_for)) AS last_out_at,
                  (array_agg(COALESCE(wm.body, wm.template_id)
                     ORDER BY COALESCE(wm.sent_at, wm.scheduled_for) DESC))[1] AS last_out_body
             FROM whatsapp_messages wm
             JOIN users u ON u.user_id = wm.user_id
            GROUP BY wm.user_id, u.first_name, u.last_name, u.phone
            ORDER BY last_out_at DESC
            LIMIT 200`,
          []
        ),
        query<{
          id: number;
          from_phone: string;
          window_expires_at: string;
          updated_at: string;
          last_body: string | null;
          last_received_at: string | null;
          message_count: number;
        }>(
          `SELECT
             wc.id,
             wc.from_phone,
             wc.window_expires_at,
             wc.updated_at,
             wim.body           AS last_body,
             wim.received_at    AS last_received_at,
             (SELECT count(*)::int FROM whatsapp_inbound_messages w2
              WHERE w2.from_phone = wc.from_phone) AS message_count
           FROM whatsapp_conversations wc
           LEFT JOIN whatsapp_inbound_messages wim ON wim.id = wc.last_inbound_id
           ORDER BY wc.updated_at DESC
           LIMIT 200`,
          []
        ),
      ]);

      type Thread = {
        key: string;
        user_id: number | null;
        conversation_id: number | null;
        name: string | null;
        phone: string | null;
        last_body: string | null;
        last_at: string | null;
        last_direction: "inbound" | "outbound" | null;
        outbound_count: number;
        inbound_count: number;
        window_expires_at: string | null;
      };

      const byKey = new Map<string, Thread>();
      for (const o of outbound.rows) {
        const key = o.phone ? `p:${o.phone}` : `u:${o.user_id}`;
        const name = [o.first_name, o.last_name].filter(Boolean).join(" ") || null;
        byKey.set(key, {
          key,
          user_id: Number(o.user_id),
          conversation_id: null,
          name,
          phone: o.phone,
          last_body: o.last_out_body,
          last_at: o.last_out_at,
          last_direction: "outbound",
          outbound_count: o.outbound_count,
          inbound_count: 0,
          window_expires_at: null,
        });
      }
      for (const c of inbound.rows) {
        const key = `p:${c.from_phone}`;
        const existing = byKey.get(key);
        if (existing) {
          existing.conversation_id = Number(c.id);
          existing.window_expires_at = c.window_expires_at;
          existing.inbound_count = c.message_count;
          if (
            c.last_received_at &&
            (!existing.last_at || new Date(c.last_received_at) > new Date(existing.last_at))
          ) {
            existing.last_body = c.last_body;
            existing.last_at = c.last_received_at;
            existing.last_direction = "inbound";
          }
        } else {
          byKey.set(key, {
            key,
            user_id: null,
            conversation_id: Number(c.id),
            name: null,
            phone: c.from_phone,
            last_body: c.last_body,
            last_at: c.last_received_at ?? c.updated_at,
            last_direction: "inbound",
            outbound_count: 0,
            inbound_count: c.message_count,
            window_expires_at: c.window_expires_at,
          });
        }
      }

      const conversations = [...byKey.values()].sort((a, b) => {
        const ta = a.last_at ? new Date(a.last_at).getTime() : 0;
        const tb = b.last_at ? new Date(b.last_at).getTime() : 0;
        return tb - ta;
      });

      res.json({ conversations });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/conversations/thread?userId=&phone= — full merged two-way
  // thread: automatic outbound (with step/booking meta) + inbound replies,
  // oldest first. Registered before any '/conversations/:id' route so the
  // literal path wins.
  router.get("/conversations/thread", async (req, res, next) => {
    const userIdRaw = req.query["userId"];
    const phone = typeof req.query["phone"] === "string" ? req.query["phone"].trim() : "";
    const userId = userIdRaw ? parseInt(String(userIdRaw), 10) : NaN;
    if (!Number.isInteger(userId) && !phone) {
      res.status(400).json({ error: "userId_or_phone_required" });
      return;
    }

    try {
      type ThreadMessage = {
        id: string;
        direction: "inbound" | "outbound";
        body: string | null;
        ts: string | null;
        stepKey?: string | null;
        bookingId?: number;
        deliveryStatus?: string;
        buttonId?: string | null;
        messageType?: string;
      };
      const messages: ThreadMessage[] = [];

      if (Number.isInteger(userId)) {
        const out = await query<{
          id: number;
          booking_id: number;
          step_key: string | null;
          body: string | null;
          template_id: string | null;
          ts: string | null;
          delivery_status: string;
        }>(
          `SELECT id, booking_id, step_key, body, template_id,
                  COALESCE(sent_at, scheduled_for)::text AS ts, delivery_status
             FROM whatsapp_messages
            WHERE user_id = $1
            ORDER BY COALESCE(sent_at, scheduled_for) ASC
            LIMIT 500`,
          [userId]
        );
        for (const m of out.rows) {
          messages.push({
            id: `out-${m.id}`,
            direction: "outbound",
            body: m.body ?? m.template_id,
            ts: m.ts,
            stepKey: m.step_key,
            bookingId: Number(m.booking_id),
            deliveryStatus: m.delivery_status,
          });
        }
      }

      let conversation: { id: number; window_expires_at: string } | null = null;
      if (phone) {
        const inb = await query<{
          id: number;
          message_type: string;
          body: string | null;
          button_id: string | null;
          ts: string;
        }>(
          `SELECT id, message_type, body, button_id, received_at::text AS ts
             FROM whatsapp_inbound_messages
            WHERE from_phone = $1
            ORDER BY received_at ASC
            LIMIT 500`,
          [phone]
        );
        for (const m of inb.rows) {
          messages.push({
            id: `in-${m.id}`,
            direction: "inbound",
            body: m.body,
            ts: m.ts,
            buttonId: m.button_id,
            messageType: m.message_type,
          });
        }

        const conv = await query<{ id: number; window_expires_at: string }>(
          `SELECT id, window_expires_at FROM whatsapp_conversations WHERE from_phone = $1`,
          [phone]
        );
        conversation = conv.rows[0] ? { id: Number(conv.rows[0].id), window_expires_at: conv.rows[0].window_expires_at } : null;
      }

      messages.sort((a, b) => {
        const ta = a.ts ? new Date(a.ts).getTime() : 0;
        const tb = b.ts ? new Date(b.ts).getTime() : 0;
        return ta - tb;
      });

      res.json({ messages, conversation });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/conversations/:id/send — admin-triggered ad-hoc message (hard rail §15)
  // Within the 24-hour customer-service window: free-form text. Outside: templates only.
  router.post("/conversations/:id/send", async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) { res.status(400).json({ error: "invalid_id" }); return; }

    const { message, template_id } = (req.body ?? {}) as {
      message?: string;
      template_id?: string;
    };
    if (!message?.trim() && !template_id?.trim()) {
      res.status(422).json({ error: "message or template_id required" });
      return;
    }

    try {
      const conv = await query<{ from_phone: string; window_expires_at: string }>(
        `SELECT from_phone, window_expires_at FROM whatsapp_conversations WHERE id = $1`,
        [id]
      );
      if (conv.rowCount === 0) { res.status(404).json({ error: "not_found" }); return; }

      const { from_phone, window_expires_at } = conv.rows[0]!;

      const waToken = process.env["WHATSAPP_API_TOKEN"];
      const waPhoneId = process.env["WHATSAPP_PHONE_ID"];

      if (!waToken || !waPhoneId) {
        res.status(503).json({ error: "whatsapp_not_configured" });
        return;
      }

      const windowOpen = new Date(window_expires_at) > new Date();

      let waPayload: object;
      if (template_id?.trim()) {
        waPayload = {
          messaging_product: "whatsapp",
          to: from_phone,
          type: "template",
          template: { name: template_id.trim(), language: { code: "nl" } },
        };
      } else if (windowOpen) {
        waPayload = {
          messaging_product: "whatsapp",
          to: from_phone,
          type: "text",
          text: { body: message!.trim() },
        };
      } else {
        res.status(422).json({
          error: "window_expired",
          detail: "24-hour reply window closed — supply a template_id.",
        });
        return;
      }

      // Governance rail: this is the human-admin `cs_reply` action. Free-form text is
      // permitted ONLY inside the 24h service window (enforced above); template sends are
      // always fine. Assert it here so the rule lives in the policy, not just this handler.
      assertAdminActionAllowed("cs_reply", {
        freeform: !template_id?.trim(),
        withinServiceWindow: windowOpen,
      });

      // Hard timeout for the WhatsApp Graph send — a hung provider socket must
      // not stall the admin request; AbortError falls into the catch → next(err)
      // (review F1).
      const WHATSAPP_SEND_TIMEOUT_MS = 10_000;
      const waRes = await fetch(
        `https://graph.facebook.com/v19.0/${waPhoneId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${waToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(waPayload),
          signal: AbortSignal.timeout(WHATSAPP_SEND_TIMEOUT_MS),
        }
      );

      if (!waRes.ok) {
        const errBody = await waRes.text().catch(() => "");
        console.error("[admin/conversations/send] WhatsApp API error:", errBody);
        res.status(502).json({ error: "whatsapp_api_error" });
        return;
      }

      const waData = (await waRes.json()) as { messages?: Array<{ id: string }> };
      res.json({ ok: true, waMessageId: waData.messages?.[0]?.id ?? null });
    } catch (err) {
      next(err);
    }
  });
}
