import React, { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MARKETING_TOKENS } from "@novel/shared";
import { api } from "../../../lib/api";
import { Button } from "../../ui/Button";

/**
 * Rich editor toolbar (marketing-email-ux spec §2): a small button row above
 * a template body textarea that inserts markdown AT THE CARET. NOT a WYSIWYG
 * editor by design (see spec "Out of scope") — every action is a plain text
 * splice on the controlled textarea value, so voiceLint (which runs on the
 * raw markdown) and the server-rendered preview (POST /templates/preview,
 * the REAL renderMarketingEmail) both keep working unmodified.
 */

const INPUT =
  "rounded-novel border border-cream-deep px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle";

export interface CaretSplice {
  text: string;
  start: number;
  end: number;
}

/**
 * Splice `insertText` into `text`, replacing whatever is between `start` and
 * `end` (the textarea's current selection — collapsed to a single caret when
 * there is no selection). Returns the new text plus the selection the caller
 * should restore: by default the caret lands immediately after the inserted
 * text, but `selectOffsets` (relative to `start`, into the newly inserted
 * text) lets a caller select a "hole" inside the snippet instead — e.g. the
 * literal "text" in `[text](url)` — so the admin can type straight over it.
 */
export function spliceAtCaret(
  text: string,
  start: number,
  end: number,
  insertText: string,
  selectOffsets?: [number, number],
): CaretSplice {
  const next = text.slice(0, start) + insertText + text.slice(end);
  const [selStart, selEnd] = selectOffsets ?? [insertText.length, insertText.length];
  return { text: next, start: start + selStart, end: start + selEnd };
}

/** Plain markdown snippets (spec §2): a marker pair with the caret left
 *  between the markers (or a literal placeholder selected for link text) so
 *  typing continues naturally. Pure data — reused by both the button click
 *  handlers below and their unit tests. */
export const MARKDOWN_SNIPPETS: Record<
  "bold" | "italic" | "heading" | "bulletList" | "link",
  { insertText: string; selectOffsets: [number, number] }
> = {
  bold: { insertText: "****", selectOffsets: [2, 2] },
  italic: { insertText: "__", selectOffsets: [1, 1] },
  heading: { insertText: "## ", selectOffsets: [3, 3] },
  bulletList: { insertText: "- ", selectOffsets: [2, 2] },
  link: { insertText: "[text](url)", selectOffsets: [1, 5] },
};

const IMAGE_MIMES = ["image/jpeg", "image/png"];

type PendingUpload = "image" | "linkedImage" | "videoThumbnail" | null;

function apiStatus(err: Error): number | null {
  const m = /^API (\d+):/.exec(err.message);
  return m ? Number(m[1]) : null;
}

export interface MarkdownInsertToolbarProps {
  /** The content language this toolbar edits — drives which MARKETING_TOKENS
   *  label (nl/en) the variable picker shows, independent of the admin's own
   *  UI locale (the panel edits NL and EN bodies side by side). */
  lang: "nl" | "en";
  textareaRef: React.RefObject<HTMLTextAreaElement>;
  value: string;
  onChange: (next: string) => void;
  /** Disambiguates data-testid / aria-label between the NL and EN instances. */
  testIdPrefix: string;
}

export function MarkdownInsertToolbar({
  lang,
  textareaRef,
  value,
  onChange,
  testIdPrefix,
}: MarkdownInsertToolbarProps) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingUploadRef = useRef<PendingUpload>(null);
  const pendingVideoUrlRef = useRef<string>("");
  const pendingSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Restore focus + selection AFTER React commits the new controlled value —
  // setting selectionRange synchronously right after onChange() would apply
  // to the textarea's still-stale DOM value.
  useLayoutEffect(() => {
    const pending = pendingSelectionRef.current;
    const el = textareaRef.current;
    if (pending && el) {
      el.focus();
      el.setSelectionRange(pending.start, pending.end);
      pendingSelectionRef.current = null;
    }
  }, [value, textareaRef]);

  function applySplice(insertText: string, selectOffsets?: [number, number]) {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const result = spliceAtCaret(value, start, end, insertText, selectOffsets);
    pendingSelectionRef.current = { start: result.start, end: result.end };
    onChange(result.text);
  }

  function snippet(key: keyof typeof MARKDOWN_SNIPPETS) {
    const s = MARKDOWN_SNIPPETS[key];
    applySplice(s.insertText, s.selectOffsets);
  }

  function openFilePicker(mode: PendingUpload) {
    setError(null);
    pendingUploadRef.current = mode;
    fileInputRef.current?.click();
  }

  function handleVideoClick() {
    setError(null);
    // eslint-disable-next-line no-alert -- lightweight prompt, matches the
    // "not WYSIWYG" minimal-tooling philosophy (spec §2, out of scope).
    const videoUrl = window.prompt(t("admin.marketing.emails.toolbar.videoUrlPrompt"));
    if (!videoUrl || !videoUrl.trim()) return;
    const wantsThumbnail = window.confirm(t("admin.marketing.emails.toolbar.videoThumbnailConfirm"));
    if (!wantsThumbnail) {
      applySplice(`[${t("admin.marketing.emails.toolbar.watchVideoLinkText")}](${videoUrl.trim()})`);
      return;
    }
    pendingVideoUrlRef.current = videoUrl.trim();
    openFilePicker("videoThumbnail");
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    e.target.value = ""; // allow re-selecting the same file later
    const mode = pendingUploadRef.current;
    pendingUploadRef.current = null;
    if (!file || !mode) return;

    if (!IMAGE_MIMES.includes(file.type)) {
      setError(t("admin.marketing.emails.toolbar.mediaTypeError"));
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const resp = await api.postRaw<{ asset: { id: string; url: string; mime: string } }>(
        "/admin/media",
        file,
        file.type,
      );
      const url = resp.asset.url;
      const imageAlt = t("admin.marketing.emails.toolbar.imageAlt");

      if (mode === "image") {
        applySplice(`![${imageAlt}](${url})`);
      } else if (mode === "linkedImage") {
        // eslint-disable-next-line no-alert
        const href = window.prompt(t("admin.marketing.emails.toolbar.linkedImageUrlPrompt"));
        if (href && href.trim()) {
          applySplice(`[![${imageAlt}](${url})](${href.trim()})`);
        } else {
          applySplice(`![${imageAlt}](${url})`);
        }
      } else if (mode === "videoThumbnail") {
        const watchAlt = t("admin.marketing.emails.toolbar.watchAlt");
        applySplice(`[![${watchAlt}](${url})](${pendingVideoUrlRef.current})`);
      }
    } catch (err) {
      const status = apiStatus(err as Error);
      const key =
        status === 415
          ? "admin.marketing.emails.toolbar.mediaTypeError"
          : status === 413
            ? "admin.marketing.emails.toolbar.mediaTooLargeError"
            : status === 422
              ? "admin.marketing.emails.toolbar.mediaInvalidError"
              : "admin.marketing.emails.toolbar.mediaUploadError";
      setError(t(key));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-1">
      <div
        className="flex flex-wrap items-center gap-1"
        role="toolbar"
        aria-label={t("admin.marketing.emails.toolbar.label")}
        data-testid={`${testIdPrefix}-toolbar`}
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="font-bold"
          aria-label={t("admin.marketing.emails.toolbar.boldAria")}
          title={t("admin.marketing.emails.toolbar.boldAria")}
          data-testid={`${testIdPrefix}-toolbar-bold`}
          onClick={() => snippet("bold")}
        >
          {t("admin.marketing.emails.toolbar.bold")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="italic"
          aria-label={t("admin.marketing.emails.toolbar.italicAria")}
          title={t("admin.marketing.emails.toolbar.italicAria")}
          data-testid={`${testIdPrefix}-toolbar-italic`}
          onClick={() => snippet("italic")}
        >
          {t("admin.marketing.emails.toolbar.italic")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={t("admin.marketing.emails.toolbar.linkAria")}
          title={t("admin.marketing.emails.toolbar.linkAria")}
          data-testid={`${testIdPrefix}-toolbar-link`}
          onClick={() => snippet("link")}
        >
          {t("admin.marketing.emails.toolbar.link")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={t("admin.marketing.emails.toolbar.headingAria")}
          title={t("admin.marketing.emails.toolbar.headingAria")}
          data-testid={`${testIdPrefix}-toolbar-heading`}
          onClick={() => snippet("heading")}
        >
          {t("admin.marketing.emails.toolbar.heading")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={t("admin.marketing.emails.toolbar.bulletListAria")}
          title={t("admin.marketing.emails.toolbar.bulletListAria")}
          data-testid={`${testIdPrefix}-toolbar-bullet-list`}
          onClick={() => snippet("bulletList")}
        >
          {t("admin.marketing.emails.toolbar.bulletList")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={t("admin.marketing.emails.toolbar.imageAria")}
          title={t("admin.marketing.emails.toolbar.imageAria")}
          data-testid={`${testIdPrefix}-toolbar-image`}
          disabled={uploading}
          onClick={() => openFilePicker("image")}
        >
          {t("admin.marketing.emails.toolbar.image")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={t("admin.marketing.emails.toolbar.linkedImageAria")}
          title={t("admin.marketing.emails.toolbar.linkedImageAria")}
          data-testid={`${testIdPrefix}-toolbar-linked-image`}
          disabled={uploading}
          onClick={() => openFilePicker("linkedImage")}
        >
          {t("admin.marketing.emails.toolbar.linkedImage")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={t("admin.marketing.emails.toolbar.videoAria")}
          title={t("admin.marketing.emails.toolbar.videoAria")}
          data-testid={`${testIdPrefix}-toolbar-video`}
          disabled={uploading}
          onClick={handleVideoClick}
        >
          {t("admin.marketing.emails.toolbar.video")}
        </Button>
        <select
          className={INPUT}
          value=""
          aria-label={t("admin.marketing.emails.toolbar.variableAria")}
          data-testid={`${testIdPrefix}-toolbar-variable`}
          onChange={(e) => {
            const tokenId = e.target.value;
            if (tokenId) applySplice(`{{${tokenId}}}`);
          }}
        >
          <option value="">{t("admin.marketing.emails.toolbar.variablePlaceholder")}</option>
          {MARKETING_TOKENS.map((token) => (
            <option key={token.id} value={token.id}>
              {lang === "nl" ? token.label_nl : token.label_en}
            </option>
          ))}
        </select>
        {uploading && (
          <span className="text-xs text-ink-soft">{t("admin.marketing.emails.toolbar.uploading")}</span>
        )}
      </div>
      {error && <p className="text-xs text-magenta-deep">{error}</p>}
      <input
        ref={fileInputRef}
        type="file"
        accept={IMAGE_MIMES.join(",")}
        className="hidden"
        data-testid={`${testIdPrefix}-toolbar-file-input`}
        onChange={(e) => void handleFileChange(e)}
      />
    </div>
  );
}
