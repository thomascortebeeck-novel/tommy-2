import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Skeleton";
import { QueryError } from "../ui/QueryError";
import { EmptyState } from "../ui/EmptyState";

/**
 * Partner outreach queue (operator 2026-08-07).
 *
 * Nothing here sends by itself. Drafting is automatic; every send is a click,
 * and the operator asked for four specific controls:
 *   1. read the draft before it goes,
 *   2. ACCEPT it explicitly — a draft is not sendable until someone has (2026-08-10),
 *   3. send one at a time rather than only as a batch,
 *   4. open it in their own mail client and send it by hand instead.
 *
 * Accepting and sending are two separate acts on purpose: accepting judges the
 * WORDS, sending judges the MOMENT. The API enforces it (dispatch loads only
 * `approved` rows) and so does the DB (a `sent` row without an approver violates
 * a CHECK) — this UI is the third layer, not the only one.
 *
 * Selection starts EMPTY and there is no select-all. Ticking is opting in to a
 * send; with marketing-category mail a stray click should send nothing.
 */

interface OutreachRow {
  outreach_id: number;
  suggestion_id: number;
  venue_name: string;
  venue_kind: "restaurant" | "activity";
  to_email: string | null;
  status: string;
  skip_reason: string | null;
  partnership_status: string;
  sent_at: string | null;
  approved_by: string | null;
  approved_at: string | null;
}

interface Preview {
  outreachId: number;
  toEmail: string | null;
  status: string;
  subject: string;
  text: string;
  mailtoUrl: string | null;
}

const STATUS_TONE: Record<string, string> = {
  drafted: "bg-cream-deep text-ink-soft",
  approved: "bg-periwinkle/40 text-ink",
  sent: "bg-novel-01 text-white",
  replied: "bg-periwinkle/30 text-ink",
  skipped: "bg-cream-deep text-magenta-deep",
  bounced: "bg-red-100 text-red-900",
};

export function OutreachTab() {
  const qc = useQueryClient();
  const [selected, setSelected] = React.useState<Set<number>>(new Set());
  const [previewId, setPreviewId] = React.useState<number | null>(null);

  const { data, isLoading, isError, refetch } = useQuery<{ outreach: OutreachRow[] }>({
    queryKey: ["admin-outreach"],
    queryFn: () => api.get<{ outreach: OutreachRow[] }>("/admin/outreach"),
  });

  const { data: preview } = useQuery<Preview>({
    queryKey: ["admin-outreach-preview", previewId],
    queryFn: () => api.get<Preview>(`/admin/outreach/${previewId}/preview`),
    enabled: previewId !== null,
  });

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["admin-outreach"] });
    setSelected(new Set());
  };

  const draft = useMutation({
    mutationFn: () => api.post<{ drafted: number }>("/admin/outreach/draft", {}),
    onSuccess: invalidate,
  });

  const dispatch = useMutation({
    mutationFn: (ids: number[]) =>
      api.post<{ sent: number }>("/admin/outreach/dispatch", { outreachIds: ids }),
    onSuccess: invalidate,
  });

  const approve = useMutation({
    mutationFn: (id: number) => api.post(`/admin/outreach/${id}/approve`, {}),
    onSuccess: invalidate,
  });

  const unapprove = useMutation({
    mutationFn: (id: number) => api.post(`/admin/outreach/${id}/unapprove`, {}),
    onSuccess: invalidate,
  });

  const suppress = useMutation({
    mutationFn: (id: number) => api.post(`/admin/outreach/${id}/suppress`, { reason: "declined" }),
    onSuccess: invalidate,
  });

  const rows = data?.outreach ?? [];
  // Only accepted drafts can be ticked or sent. A `drafted` row is a thing to
  // READ, not a thing to dispatch.
  const sendable = rows.filter((r) => r.status === "approved" && r.to_email);
  const awaitingReview = rows.filter((r) => r.status === "drafted").length;

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-4" data-testid="outreach-tab">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-marker text-2xl text-ink">Partner outreach</h2>
          <p className="text-sm text-ink-soft">
            Drafts are built automatically. Nothing is sent until you send it.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => draft.mutate()}
            loading={draft.isPending}
            data-testid="outreach-build-drafts"
          >
            Build drafts
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={selected.size === 0 || dispatch.isPending}
            loading={dispatch.isPending}
            onClick={() => dispatch.mutate([...selected])}
            data-testid="outreach-send-selected"
          >
            {selected.size === 0 ? "Send selected" : `Send ${selected.size} selected`}
          </Button>
        </div>
      </div>

      {isLoading && <Skeleton radius="lg" className="h-40 w-full" />}
      {isError && <QueryError onRetry={() => void refetch()} />}

      {!isLoading && !isError && rows.length === 0 && (
        <EmptyState
          data-testid="outreach-empty"
          title="No drafts yet"
          body="Build drafts to see every probed venue that still needs a partnership request."
        />
      )}

      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-novel-lg bg-white shadow-novel">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-cream-deep text-left text-ink-soft">
                <th className="w-10 p-3">
                  {/* No "select all": with marketing mail the safe default is
                      that nothing is ticked until someone ticks it. */}
                  <span className="sr-only">Select</span>
                </th>
                <th className="p-3">Venue</th>
                <th className="p-3">To</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const canApprove = r.status === "drafted" && !!r.to_email;
                const canSend = r.status === "approved" && !!r.to_email;
                return (
                  <tr key={r.outreach_id} className="border-b border-cream-deep/60" data-testid="outreach-row">
                    <td className="p-3">
                      <input
                        type="checkbox"
                        checked={selected.has(r.outreach_id)}
                        onChange={() => toggle(r.outreach_id)}
                        disabled={!canSend}
                        aria-label={`Select ${r.venue_name}`}
                        data-testid={`outreach-select-${r.outreach_id}`}
                      />
                    </td>
                    <td className="p-3">
                      <span className="font-semibold text-ink">{r.venue_name}</span>
                      <span className="block text-xs text-ink-soft">{r.venue_kind}</span>
                    </td>
                    <td className="p-3 text-ink-soft">
                      {r.to_email ?? (
                        <span className="text-magenta-deep" data-testid="outreach-no-email">
                          no address, needs a human
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      <span className={`rounded-novel-pill px-2 py-0.5 text-[11px] ${STATUS_TONE[r.status] ?? "bg-cream-deep"}`}>
                        {r.status}
                        {r.skip_reason ? `: ${r.skip_reason}` : ""}
                      </span>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewId(r.outreach_id)}
                          className="text-periwinkle underline"
                          data-testid={`outreach-preview-${r.outreach_id}`}
                        >
                          Preview
                        </button>
                        {canApprove && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => approve.mutate(r.outreach_id)}
                            data-testid={`outreach-approve-${r.outreach_id}`}
                          >
                            Accept
                          </Button>
                        )}
                        {canSend && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => dispatch.mutate([r.outreach_id])}
                              data-testid={`outreach-send-one-${r.outreach_id}`}
                            >
                              Send
                            </Button>
                            <button
                              type="button"
                              onClick={() => unapprove.mutate(r.outreach_id)}
                              className="text-ink-soft underline"
                              title="Undo acceptance"
                              data-testid={`outreach-unapprove-${r.outreach_id}`}
                            >
                              Undo
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => suppress.mutate(r.outreach_id)}
                          className="text-ink-soft underline"
                          title="Never contact this address again"
                          data-testid={`outreach-suppress-${r.outreach_id}`}
                        >
                          Do not contact
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {previewId !== null && preview && (
        <div className="rounded-novel-lg bg-white p-5 shadow-novel-long space-y-3" data-testid="outreach-preview">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-wide text-ink-soft">To</p>
              <p className="font-semibold text-ink">{preview.toEmail}</p>
              <p className="mt-2 text-xs uppercase tracking-wide text-ink-soft">Subject</p>
              <p className="font-semibold text-ink">{preview.subject}</p>
            </div>
            <button type="button" onClick={() => setPreviewId(null)} className="text-ink-soft underline">
              Close
            </button>
          </div>
          <pre className="whitespace-pre-wrap rounded-novel bg-cream p-4 text-sm text-ink">
            {preview.text}
          </pre>
          <div className="flex flex-wrap items-center gap-2">
            {/* Sending from your own mailbox: the most conservative option, and
                the one the operator asked for. Nothing leaves the API at all. */}
            {preview.mailtoUrl && (
              <a
                href={preview.mailtoUrl}
                className="text-periwinkle underline"
                data-testid="outreach-open-in-mail"
              >
                Open in my email client
              </a>
            )}
            {/* Accept lives here too: this is where the words are actually read,
                so it is where accepting them belongs. */}
            {preview.status === "drafted" && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => approve.mutate(preview.outreachId)}
                data-testid="outreach-approve-from-preview"
              >
                Accept this draft
              </Button>
            )}
            {preview.status === "approved" && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => dispatch.mutate([preview.outreachId])}
                data-testid="outreach-send-from-preview"
              >
                Send this one
              </Button>
            )}
          </div>
        </div>
      )}

      <p className="text-xs text-ink-soft">
        {awaitingReview} awaiting your review, {sendable.length} accepted and ready to send.
        A draft has to be accepted before it can be sent, nothing goes out until you press
        send, and an address you mark &quot;do not contact&quot; is never written to again.
      </p>
    </div>
  );
}
