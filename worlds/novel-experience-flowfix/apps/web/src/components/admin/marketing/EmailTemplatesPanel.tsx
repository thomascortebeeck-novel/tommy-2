import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../../lib/api";
import { notifyCritical } from "../../../lib/notify";
import { useAuth } from "../../../auth/AuthContext";
import { Button } from "../../ui/Button";
import { QueryError } from "../../ui/QueryError";
import { Skeleton } from "../../ui/Skeleton";
import { voiceLint } from "./voiceLint";
import {
  MarketingFilterBar,
  filterMarketingRows,
  DEFAULT_MARKETING_FILTER_STATE,
  type MarketingFilterState,
} from "./MarketingFilterBar";
import { MarkdownInsertToolbar } from "./MarkdownToolbar";

/**
 * Email templates panel (Task 10, Part A). Left = template list (status
 * chips + "New template"); right = the NL/EN editor form with a debounced
 * live preview (POST /admin/templates/preview, rendered by the REAL
 * renderMarketingEmail server-side — no client markdown renderer, zero
 * client/server drift) and a "send test to my email" action.
 */

interface TemplateRow {
  id: number;
  template_key: string;
  channel: string;
  kind: "marketing" | "transactional";
  name: string;
  subject_nl: string;
  subject_en: string;
  body_md_nl: string;
  body_md_en: string;
  cta_label_nl: string | null;
  cta_label_en: string | null;
  cta_url: string | null;
  utm_campaign: string | null;
  goal: string | null;
  status: "draft" | "active" | "archived";
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

interface PreviewResult {
  subject: string;
  html: string;
}

interface TestSendResult {
  enqueued: boolean;
  reason?: string;
}

/** api.post throws `Error("API <status>: <jsonBody>")` on a non-2xx response
 *  (see lib/api.ts). Pull the `error` code out of the JSON body so the UI can
 *  show a specific message (no_recipient, validation) instead of a generic
 *  failure line. Returns null when the body can't be parsed as such. */
function apiErrorCode(err: Error): string | null {
  const match = /^API \d+: (.*)$/s.exec(err.message);
  if (!match) return null;
  try {
    const body: unknown = JSON.parse(match[1] as string);
    if (body && typeof body === "object" && "error" in body && typeof (body as { error: unknown }).error === "string") {
      return (body as { error: string }).error;
    }
    return null;
  } catch {
    return null;
  }
}

const INPUT =
  "w-full rounded-novel border border-cream-deep px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle";

const EMPTY_FORM = {
  templateKey: "",
  name: "",
  channel: "email" as "email" | "push",
  kind: "marketing" as "marketing" | "transactional",
  subjectNl: "",
  subjectEn: "",
  bodyMdNl: "",
  bodyMdEn: "",
  ctaLabelNl: "",
  ctaLabelEn: "",
  ctaUrl: "",
  goal: "",
  status: "draft" as "draft" | "active" | "archived",
};

type FormState = typeof EMPTY_FORM;

function rowToForm(row: TemplateRow): FormState {
  return {
    templateKey: row.template_key,
    name: row.name,
    channel: row.channel === "push" ? "push" : "email",
    kind: row.kind,
    subjectNl: row.subject_nl,
    subjectEn: row.subject_en,
    bodyMdNl: row.body_md_nl,
    bodyMdEn: row.body_md_en,
    ctaLabelNl: row.cta_label_nl ?? "",
    ctaLabelEn: row.cta_label_en ?? "",
    ctaUrl: row.cta_url ?? "",
    goal: row.goal ?? "",
    status: row.status,
  };
}

/** Form state → API payload. Blank optional fields are OMITTED (never sent as
 *  ""), since ctaUrl is `z.string().url().optional()` server-side — an empty
 *  string would fail url validation where `undefined` correctly skips it. */
function formToPayload(f: FormState) {
  const opt = (v: string) => (v.trim() === "" ? undefined : v.trim());
  // Push templates reuse the email columns: subject = title, body_md = body,
  // cta_url = deep-link. CTA labels are email-only, so they are omitted on push.
  const isPush = f.channel === "push";
  return {
    name: f.name.trim(),
    channel: f.channel,
    kind: f.kind,
    subjectNl: f.subjectNl,
    subjectEn: f.subjectEn,
    bodyMdNl: f.bodyMdNl,
    bodyMdEn: f.bodyMdEn,
    ctaLabelNl: isPush ? undefined : opt(f.ctaLabelNl),
    ctaLabelEn: isPush ? undefined : opt(f.ctaLabelEn),
    ctaUrl: opt(f.ctaUrl),
    goal: opt(f.goal),
    status: f.status,
  };
}

function StatusChip({ status }: { status: string }) {
  const { t } = useTranslation();
  const cls =
    status === "active"
      ? "bg-green-100 text-green-700"
      : status === "archived"
        ? "bg-ink-soft/10 text-ink-soft"
        : "bg-cream-deep text-ink-soft";
  return (
    <span className={`shrink-0 rounded-novel-pill px-2 py-0.5 text-xs font-medium ${cls}`}>
      {t(`admin.marketing.status.${status}`)}
    </span>
  );
}

/** Non-blocking voice warnings rendered under a text field (magenta-deep —
 *  AA-contrast brand accent; amber-* is off-brand per the palette guard). */
function LintWarnings({ text }: { text: string }) {
  const { t } = useTranslation();
  const warnings = voiceLint(text);
  if (warnings.length === 0) return null;
  return (
    <ul className="mt-1 space-y-0.5">
      {warnings.map((key) => (
        <li key={key} className="text-xs text-magenta-deep">
          {t(key)}
        </li>
      ))}
    </ul>
  );
}

function TemplateEditor({
  template,
  onDone,
  onCancel,
}: {
  template: TemplateRow | null; // null = create
  onDone: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const qc = useQueryClient();
  const isEdit = template !== null;
  const [form, setForm] = useState<FormState>(template ? rowToForm(template) : { ...EMPTY_FORM });
  // Backing DOM refs for the insert toolbars (§2): they read selectionStart/End
  // off the real textarea element to splice markdown at the caret.
  const bodyNlRef = useRef<HTMLTextAreaElement>(null);
  const bodyEnRef = useRef<HTMLTextAreaElement>(null);
  const [feedback, setFeedback] = useState<{ msg: string; ok: boolean } | null>(null);
  const [previewNl, setPreviewNl] = useState<PreviewResult | null>(null);
  const [previewEn, setPreviewEn] = useState<PreviewResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Tracks the post-save auto-close timer so it can be cancelled on unmount —
  // without this, a stale timer from a prior save (in a torn-down instance) could
  // fire and close a different editor. Belt-and-braces with the `key` remount on
  // the <TemplateEditor> element (see the panel body): the key resets form state
  // per record, this ref makes sure no orphaned timer survives the remount.
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  }, []);
  const [testSendState, setTestSendState] = useState<
    "idle" | "sending" | "sent" | "suppressed" | "error"
  >("idle");
  const [testSendErrorCode, setTestSendErrorCode] = useState<string | null>(null);
  // Prefilled with the admin's own address when Firebase auth knows it;
  // left blank (placeholder-only) otherwise. The admin can overwrite it.
  const [testTo, setTestTo] = useState(user?.email ?? "");

  const patch = (p: Partial<FormState>) => setForm((f) => ({ ...f, ...p }));

  const saveMutation = useMutation<{ id: number }, Error, void>({
    mutationFn: () => {
      const payload = formToPayload(form);
      return isEdit
        ? api.patch<{ id: number }>(`/admin/templates/${template!.id}`, payload)
        : api.post<{ id: number }>("/admin/templates", {
            templateKey: form.templateKey.trim(),
            ...payload,
          });
    },
    onSuccess: () => {
      setFeedback({ msg: t("admin.marketing.emails.saved"), ok: true });
      void qc.invalidateQueries({ queryKey: ["admin", "marketing", "templates"] });
      closeTimerRef.current = setTimeout(onDone, 600);
    },
    onError: () => setFeedback({ msg: t("admin.marketing.emails.saveError"), ok: false }),
  });

  const testSendMutation = useMutation<TestSendResult, Error, void>({
    mutationFn: () => {
      const to = testTo.trim();
      return api.post<TestSendResult>(`/admin/templates/${template!.id}/test-send`, {
        nonce: crypto.randomUUID(),
        ...(to ? { to } : {}),
      });
    },
    onMutate: () => {
      setTestSendState("sending");
      setTestSendErrorCode(null);
    },
    onSuccess: (res) => setTestSendState(res.enqueued ? "sent" : "suppressed"),
    onError: (err) => {
      setTestSendErrorCode(apiErrorCode(err));
      setTestSendState("error");
    },
  });

  // Debounced live preview (500ms) — one POST /templates/preview per language,
  // fed by the REAL renderMarketingEmail server-side so the preview can never
  // drift from what actually sends.
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    // The live preview renders the REAL email template; push has no email HTML,
    // so it is skipped entirely for the push composer.
    if (
      form.channel !== "email" ||
      (!form.subjectNl && !form.subjectEn && !form.bodyMdNl && !form.bodyMdEn)
    ) {
      setPreviewNl(null);
      setPreviewEn(null);
      return;
    }
    debounceRef.current = setTimeout(() => {
      const base = {
        templateKey: form.templateKey.trim() || undefined,
        name: form.name.trim() || undefined,
        kind: form.kind,
        subjectNl: form.subjectNl,
        subjectEn: form.subjectEn,
        bodyMdNl: form.bodyMdNl,
        bodyMdEn: form.bodyMdEn,
        ctaLabelNl: form.ctaLabelNl.trim() || undefined,
        ctaLabelEn: form.ctaLabelEn.trim() || undefined,
        ctaUrl: form.ctaUrl.trim() || undefined,
      };
      setPreviewLoading(true);
      Promise.all([
        api.post<PreviewResult>("/admin/templates/preview", { ...base, lang: "nl" }),
        api.post<PreviewResult>("/admin/templates/preview", { ...base, lang: "en" }),
      ])
        .then(([nl, en]) => {
          setPreviewNl(nl);
          setPreviewEn(en);
        })
        .catch(() => {
          // Preview is a nicety, not the save path — swallow and keep the last
          // good preview rather than surfacing a form-blocking error.
        })
        .finally(() => setPreviewLoading(false));
    }, 500);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [
    form.subjectNl,
    form.subjectEn,
    form.bodyMdNl,
    form.bodyMdEn,
    form.ctaLabelNl,
    form.ctaLabelEn,
    form.ctaUrl,
    form.channel,
    form.kind,
    form.name,
    form.templateKey,
  ]);

  // Test-send enqueues an email_messages row, so it is email-only.
  const canTestSend = isEdit && template!.status !== "archived" && form.channel === "email";
  const isPush = form.channel === "push";

  return (
    <form
      data-testid="template-editor"
      className="space-y-4 rounded-novel bg-white p-4 shadow-novel"
      onSubmit={(e) => {
        e.preventDefault();
        setFeedback(null);
        saveMutation.mutate();
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
            {t("admin.marketing.emails.field.templateKey")}
          </span>
          <input
            required
            disabled={isEdit}
            className={INPUT}
            value={form.templateKey}
            data-testid="template-key-input"
            onChange={(e) => patch({ templateKey: e.target.value })}
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
            {t("admin.marketing.emails.field.name")}
          </span>
          <input
            required
            className={INPUT}
            value={form.name}
            data-testid="template-name-input"
            onChange={(e) => patch({ name: e.target.value })}
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
            {t("admin.marketing.emails.field.channel")}
          </span>
          {/* Channel is immutable after create (mirrors template key). */}
          <select
            disabled={isEdit}
            className={INPUT}
            value={form.channel}
            data-testid="template-channel-select"
            onChange={(e) => patch({ channel: e.target.value as FormState["channel"] })}
          >
            <option value="email">{t("admin.marketing.channel.email")}</option>
            <option value="push">{t("admin.marketing.channel.push")}</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
            {t("admin.marketing.emails.field.kind")}
          </span>
          <select
            className={INPUT}
            value={form.kind}
            onChange={(e) => patch({ kind: e.target.value as FormState["kind"] })}
          >
            <option value="marketing">{t("admin.marketing.kind.marketing")}</option>
            <option value="transactional">{t("admin.marketing.kind.transactional")}</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
            {t("admin.marketing.emails.field.goal")}
          </span>
          <input
            className={INPUT}
            list="marketing-goal-suggestions"
            value={form.goal}
            onChange={(e) => patch({ goal: e.target.value })}
          />
          <datalist id="marketing-goal-suggestions">
            <option value="purchase" />
          </datalist>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
            {t("admin.marketing.emails.field.status")}
          </span>
          <select
            className={INPUT}
            value={form.status}
            onChange={(e) => patch({ status: e.target.value as FormState["status"] })}
          >
            <option value="draft">{t("admin.marketing.status.draft")}</option>
            <option value="active">{t("admin.marketing.status.active")}</option>
            <option value="archived">{t("admin.marketing.status.archived")}</option>
          </select>
        </label>
      </div>

      {isPush ? (
        // Push composer: title (subject) / body (body_md) / deep-link (cta_url).
        // No email markdown CTA label and no HTML preview; voiceLint still runs.
        <div className="space-y-4">
          <p className="text-xs text-ink-soft">{t("admin.marketing.emails.pushHint")}</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft/70">NL</p>
              <label className="block text-sm">
                <span className="mb-1 block text-xs text-ink-soft/70">
                  {t("admin.marketing.emails.field.titleNl")}
                </span>
                <input
                  required
                  className={INPUT}
                  value={form.subjectNl}
                  data-testid="push-title-nl-input"
                  onChange={(e) => patch({ subjectNl: e.target.value })}
                />
                <LintWarnings text={form.subjectNl} />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-xs text-ink-soft/70">
                  {t("admin.marketing.emails.field.pushBodyNl")}
                </span>
                <textarea
                  required
                  rows={4}
                  className={INPUT}
                  value={form.bodyMdNl}
                  data-testid="push-body-nl-input"
                  onChange={(e) => patch({ bodyMdNl: e.target.value })}
                />
                <LintWarnings text={form.bodyMdNl} />
              </label>
            </div>
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft/70">EN</p>
              <label className="block text-sm">
                <span className="mb-1 block text-xs text-ink-soft/70">
                  {t("admin.marketing.emails.field.titleEn")}
                </span>
                <input
                  required
                  className={INPUT}
                  value={form.subjectEn}
                  data-testid="push-title-en-input"
                  onChange={(e) => patch({ subjectEn: e.target.value })}
                />
                <LintWarnings text={form.subjectEn} />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-xs text-ink-soft/70">
                  {t("admin.marketing.emails.field.pushBodyEn")}
                </span>
                <textarea
                  required
                  rows={4}
                  className={INPUT}
                  value={form.bodyMdEn}
                  data-testid="push-body-en-input"
                  onChange={(e) => patch({ bodyMdEn: e.target.value })}
                />
                <LintWarnings text={form.bodyMdEn} />
              </label>
            </div>
          </div>
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
              {t("admin.marketing.emails.field.deepLink")}
            </span>
            <input
              type="url"
              className={INPUT}
              value={form.ctaUrl}
              data-testid="push-deeplink-input"
              onChange={(e) => patch({ ctaUrl: e.target.value })}
            />
          </label>
        </div>
      ) : (
        <>
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
              {t("admin.marketing.emails.field.ctaUrl")}
            </span>
            <input
              type="url"
              className={INPUT}
              value={form.ctaUrl}
              onChange={(e) => patch({ ctaUrl: e.target.value })}
            />
          </label>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft/70">NL</p>
              <label className="block text-sm">
                <span className="mb-1 block text-xs text-ink-soft/70">
                  {t("admin.marketing.emails.field.subjectNl")}
                </span>
                <input
                  required
                  className={INPUT}
                  value={form.subjectNl}
                  onChange={(e) => patch({ subjectNl: e.target.value })}
                />
                <LintWarnings text={form.subjectNl} />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-xs text-ink-soft/70">
                  {t("admin.marketing.emails.field.bodyNl")}
                </span>
                <MarkdownInsertToolbar
                  lang="nl"
                  textareaRef={bodyNlRef}
                  value={form.bodyMdNl}
                  onChange={(next) => patch({ bodyMdNl: next })}
                  testIdPrefix="body-nl"
                />
                <textarea
                  required
                  rows={8}
                  className={`${INPUT} mt-1`}
                  ref={bodyNlRef}
                  value={form.bodyMdNl}
                  onChange={(e) => patch({ bodyMdNl: e.target.value })}
                />
                <LintWarnings text={form.bodyMdNl} />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-xs text-ink-soft/70">
                  {t("admin.marketing.emails.field.ctaLabelNl")}
                </span>
                <input
                  className={INPUT}
                  value={form.ctaLabelNl}
                  onChange={(e) => patch({ ctaLabelNl: e.target.value })}
                />
                <LintWarnings text={form.ctaLabelNl} />
              </label>
            </div>
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft/70">EN</p>
              <label className="block text-sm">
                <span className="mb-1 block text-xs text-ink-soft/70">
                  {t("admin.marketing.emails.field.subjectEn")}
                </span>
                <input
                  required
                  className={INPUT}
                  value={form.subjectEn}
                  onChange={(e) => patch({ subjectEn: e.target.value })}
                />
                <LintWarnings text={form.subjectEn} />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-xs text-ink-soft/70">
                  {t("admin.marketing.emails.field.bodyEn")}
                </span>
                <MarkdownInsertToolbar
                  lang="en"
                  textareaRef={bodyEnRef}
                  value={form.bodyMdEn}
                  onChange={(next) => patch({ bodyMdEn: next })}
                  testIdPrefix="body-en"
                />
                <textarea
                  required
                  rows={8}
                  className={`${INPUT} mt-1`}
                  ref={bodyEnRef}
                  value={form.bodyMdEn}
                  onChange={(e) => patch({ bodyMdEn: e.target.value })}
                />
                <LintWarnings text={form.bodyMdEn} />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-xs text-ink-soft/70">
                  {t("admin.marketing.emails.field.ctaLabelEn")}
                </span>
                <input
                  className={INPUT}
                  value={form.ctaLabelEn}
                  onChange={(e) => patch({ ctaLabelEn: e.target.value })}
                />
                <LintWarnings text={form.ctaLabelEn} />
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
              {t("admin.marketing.emails.preview.title")}
              {previewLoading && (
                <span className="ml-2 normal-case font-normal text-ink-soft">
                  {t("admin.marketing.emails.preview.loading")}
                </span>
              )}
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <p className="mb-1 text-xs text-ink-soft">{t("admin.marketing.emails.preview.nl")}</p>
                <iframe
                  title={t("admin.marketing.emails.preview.nl")}
                  data-testid="preview-iframe-nl"
                  srcDoc={previewNl?.html ?? ""}
                  className="h-64 w-full rounded-novel border border-cream-deep bg-white"
                />
              </div>
              <div>
                <p className="mb-1 text-xs text-ink-soft">{t("admin.marketing.emails.preview.en")}</p>
                <iframe
                  title={t("admin.marketing.emails.preview.en")}
                  data-testid="preview-iframe-en"
                  srcDoc={previewEn?.html ?? ""}
                  className="h-64 w-full rounded-novel border border-cream-deep bg-white"
                />
              </div>
            </div>
          </div>
        </>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          variant="primary"
          size="sm"
          loading={saveMutation.isPending}
          data-testid="save-template-btn"
        >
          {t("admin.marketing.emails.save")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t("admin.marketing.emails.cancel")}
        </Button>
        {canTestSend && (
          <>
            <input
              type="email"
              className={`${INPUT} w-56`}
              data-testid="test-send-to-input"
              aria-label={t("admin.marketing.emails.testSend.toLabel")}
              placeholder={t("admin.marketing.emails.testSend.toPlaceholder")}
              value={testTo}
              onChange={(e) => setTestTo(e.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={testSendMutation.isPending}
              data-testid="test-send-btn"
              onClick={() => testSendMutation.mutate()}
            >
              {t("admin.marketing.emails.testSend.button")}
            </Button>
          </>
        )}
        {testSendState === "sent" && (
          <p className="text-xs text-green-600">{t("admin.marketing.emails.testSend.sent")}</p>
        )}
        {testSendState === "suppressed" && (
          <p className="text-xs text-magenta-deep">{t("admin.marketing.emails.testSend.suppressed")}</p>
        )}
        {testSendState === "error" && (
          <p className="text-xs text-red-500">
            {testSendErrorCode === "no_recipient"
              ? t("admin.marketing.emails.testSend.noRecipient")
              : testSendErrorCode === "validation"
                ? t("admin.marketing.emails.testSend.invalidTo")
                : t("admin.marketing.emails.testSend.error")}
          </p>
        )}
        {feedback && (
          <p className={`text-xs ${feedback.ok ? "text-green-600" : "text-red-500"}`}>{feedback.msg}</p>
        )}
        {canTestSend && (
          <p className="w-full text-xs text-ink-soft/70">{t("admin.marketing.emails.testSend.hint")}</p>
        )}
      </div>
    </form>
  );
}

export function EmailTemplatesPanel() {
  const { t } = useTranslation();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<TemplateRow | null>(null);
  const [filters, setFilters] = useState<MarketingFilterState>(DEFAULT_MARKETING_FILTER_STATE);

  const listQuery = useQuery<{ templates: TemplateRow[] }>({
    queryKey: ["admin", "marketing", "templates"],
    queryFn: () => api.get<{ templates: TemplateRow[] }>("/admin/templates"),
  });

  useEffect(() => {
    if (listQuery.isError) {
      notifyCritical("admin/marketing-templates-fetch", "Failed to load marketing templates");
    }
  }, [listQuery.isError]);

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingTemplate(null);
  };

  if (listQuery.isLoading) {
    return (
      <div role="status" aria-label={t("common.loading")} className="space-y-2 py-4">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} radius="md" className="h-12 w-full" />
        ))}
      </div>
    );
  }
  if (listQuery.isError) return <QueryError onRetry={() => void listQuery.refetch()} />;

  const templates = listQuery.data?.templates ?? [];
  const filteredTemplates = filterMarketingRows(templates, filters, {
    getSearchText: (tpl) => [tpl.name, tpl.template_key],
    getKind: (tpl) => tpl.kind,
    getStatus: (tpl) => tpl.status,
    getChannel: (tpl) => tpl.channel,
  });

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_1fr]">
      <div className="space-y-3">
        <p className="text-xs text-ink-soft">{t("admin.marketing.emails.subtitle")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            data-testid="new-template-btn"
            onClick={() => {
              setEditingTemplate(null);
              setEditorOpen(true);
            }}
          >
            {t("admin.marketing.emails.newTemplate")}
          </Button>
        </div>
        {templates.length === 0 ? (
          <p className="py-6 text-sm text-ink-soft">{t("admin.marketing.emails.listEmpty")}</p>
        ) : (
          <>
            <MarketingFilterBar
              filters={filters}
              onChange={setFilters}
              searchLabel={t("admin.marketing.filters.searchLabel")}
              searchPlaceholder={t("admin.marketing.filters.searchPlaceholder")}
              channelOptions={[
                { value: "email", label: t("admin.marketing.channel.email") },
                { value: "push", label: t("admin.marketing.channel.push") },
              ]}
              channelLabel={t("admin.marketing.filter.channelLabel")}
              channelAllLabel={t("admin.marketing.filter.all")}
              kindOptions={[
                { value: "marketing", label: t("admin.marketing.kind.marketing") },
                { value: "transactional", label: t("admin.marketing.kind.transactional") },
              ]}
              kindLabel={t("admin.marketing.filters.kindLabel")}
              kindAllLabel={t("admin.marketing.filters.kindAll")}
              statusOptions={[
                { value: "draft", label: t("admin.marketing.status.draft") },
                { value: "active", label: t("admin.marketing.status.active") },
                { value: "archived", label: t("admin.marketing.status.archived") },
              ]}
              statusLabel={t("admin.marketing.filters.statusLabel")}
              statusAllLabel={t("admin.marketing.filters.statusAll")}
              includeArchivedLabel={t("admin.marketing.filters.includeArchived")}
            />
            {filteredTemplates.length === 0 ? (
              <p className="py-6 text-sm text-ink-soft">{t("admin.marketing.filters.noMatches")}</p>
            ) : (
              <div
                className="divide-y divide-cream-deep overflow-hidden rounded-novel bg-white shadow-novel"
                data-testid="templates-list"
              >
                {filteredTemplates.map((tpl) => {
                  const isSelected = editorOpen && editingTemplate?.id === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      aria-current={isSelected}
                      data-testid={`edit-template-${tpl.id}`}
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle ${
                        isSelected ? "bg-periwinkle/15 ring-1 ring-inset ring-periwinkle" : "hover:bg-cream"
                      }`}
                      onClick={() => {
                        setEditingTemplate(tpl);
                        setEditorOpen(true);
                      }}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-ink">{tpl.name}</span>
                        <span className="block truncate font-mono text-xs text-ink-soft">{tpl.template_key}</span>
                      </span>
                      <StatusChip status={tpl.status} />
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      <div>
        {editorOpen ? (
          // `key` forces a remount when the selected template changes (or on the
          // create/edit switch). Without it, clicking template B while A's editor
          // is open reuses the same instance: the fields keep showing A but
          // saveMutation closes over B's id — so Save silently PATCHes B with A's
          // content. The remount re-initializes form state from the new record.
          <TemplateEditor
            key={editingTemplate?.id ?? "new"}
            template={editingTemplate}
            onDone={closeEditor}
            onCancel={closeEditor}
          />
        ) : (
          <div className="py-16 flex flex-col items-center gap-3">
            <span className="font-marker text-2xl text-ink-soft/40">novel?</span>
            <p className="font-hand text-ink-soft text-lg">{t("admin.marketing.emails.selectPrompt")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
