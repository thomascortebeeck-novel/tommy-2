import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api";
import { Button } from "../ui/Button";

const INPUT =
  "w-full rounded-novel border border-cream-deep px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle";

export interface TaxonDraft {
  key: string;
  slug: string;
  nameNl: string;
  nameEn: string;
  descriptionNl: string;
  descriptionEn: string;
  tags: string[];
  imageAssetId: string | null;
  imageUrl: string | null;
  seoTitleNl: string;
  seoTitleEn: string;
  seoDescriptionNl: string;
  seoDescriptionEn: string;
  ogImageUrl: string | null;
  noindex: boolean;
}

export interface TaxonEditFormProps {
  mode: "create" | "edit";
  initial: Partial<TaxonDraft> | null;
  urlPrefix: string;
  lockKeyAndSlug?: boolean;
  saving: boolean;
  error?: string | null;
  onSubmit: (draft: TaxonDraft) => void;
  onCancel: () => void;
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function TaxonEditForm({
  mode, initial, urlPrefix, lockKeyAndSlug, saving, error, onSubmit, onCancel,
}: TaxonEditFormProps): JSX.Element {
  const { t } = useTranslation();
  const isEdit = mode === "edit";
  const [lang, setLang] = useState<"nl" | "en">("en");

  const [key, setKey] = useState(initial?.key ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(isEdit);
  const [nameNl, setNameNl] = useState(initial?.nameNl ?? "");
  const [nameEn, setNameEn] = useState(initial?.nameEn ?? "");
  const [descNl, setDescNl] = useState(initial?.descriptionNl ?? "");
  const [descEn, setDescEn] = useState(initial?.descriptionEn ?? "");
  const [tags, setTags] = useState((initial?.tags ?? []).join(", "));
  const [imageAssetId, setImageAssetId] = useState<string | null>(initial?.imageAssetId ?? null);
  const [imageUrl, setImageUrl] = useState<string | null>(initial?.imageUrl ?? null);
  const [seoTitleNl, setSeoTitleNl] = useState(initial?.seoTitleNl ?? "");
  const [seoTitleEn, setSeoTitleEn] = useState(initial?.seoTitleEn ?? "");
  const [seoDescNl, setSeoDescNl] = useState(initial?.seoDescriptionNl ?? "");
  const [seoDescEn, setSeoDescEn] = useState(initial?.seoDescriptionEn ?? "");
  const [noindex, setNoindex] = useState(initial?.noindex ?? false);
  const [uploading, setUploading] = useState(false);

  const name = lang === "nl" ? nameNl : nameEn;
  const setName = (v: string) => {
    if (lang === "nl") setNameNl(v);
    else setNameEn(v);
    if (!isEdit && !slugTouched && !lockKeyAndSlug) {
      const s = slugify(v);
      setSlug(s);
      if (!key) setKey(s);
    }
  };
  const desc = lang === "nl" ? descNl : descEn;
  const setDesc = (v: string) => (lang === "nl" ? setDescNl(v) : setDescEn(v));
  const seoTitle = lang === "nl" ? seoTitleNl : seoTitleEn;
  const setSeoTitle = (v: string) => (lang === "nl" ? setSeoTitleNl(v) : setSeoTitleEn(v));
  const seoDesc = lang === "nl" ? seoDescNl : seoDescEn;
  const setSeoDesc = (v: string) => (lang === "nl" ? setSeoDescNl(v) : setSeoDescEn(v));

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { asset } = await api.postRaw<{ asset: { id: string; url: string } }>(
        "/admin/media", file, file.type,
      );
      setImageAssetId(asset.id);
      setImageUrl(asset.url);
    } finally {
      setUploading(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    onSubmit({
      key: key.trim(),
      slug: slug.trim(),
      nameNl: nameNl.trim(),
      nameEn: nameEn.trim(),
      descriptionNl: descNl.trim(),
      descriptionEn: descEn.trim(),
      tags: tags.split(",").map((s) => s.trim()).filter(Boolean),
      imageAssetId,
      imageUrl,
      seoTitleNl: seoTitleNl.trim(),
      seoTitleEn: seoTitleEn.trim(),
      seoDescriptionNl: seoDescNl.trim(),
      seoDescriptionEn: seoDescEn.trim(),
      ogImageUrl: null,
      noindex,
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-novel border border-cream-deep bg-white p-4">
      <div className="flex items-center justify-end gap-1" role="tablist" aria-label="NL / EN">
        {(["nl", "en"] as const).map((lng) => (
          <button
            key={lng}
            type="button"
            role="tab"
            aria-selected={lang === lng}
            data-testid={`taxon-lang-${lng}`}
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              lang === lng ? "bg-violet text-white" : "bg-cream-deep text-ink-soft"
            }`}
            onClick={() => setLang(lng)}
          >
            {lng.toUpperCase()}
          </button>
        ))}
      </div>

      <label className="block text-sm">
        <span className="mb-1 block font-semibold text-ink-soft">{t("admin.taxon.nameField")}</span>
        <input
          className={INPUT}
          data-testid="taxon-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </label>

      {!lockKeyAndSlug && (
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-ink-soft">key</span>
            <input
              className={INPUT}
              data-testid="taxon-key"
              value={key}
              disabled={isEdit}
              onChange={(e) => setKey(e.target.value)}
              required
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-ink-soft">{t("admin.taxon.slugField")}</span>
            <input
              className={INPUT}
              data-testid="taxon-slug"
              value={slug}
              disabled={isEdit}
              onChange={(e) => { setSlug(e.target.value); setSlugTouched(true); }}
              required
            />
            <span className="mt-1 block text-[11px] text-ink-soft">{urlPrefix}/{slug || "…"}</span>
          </label>
        </div>
      )}

      <label className="block text-sm">
        <span className="mb-1 block font-semibold text-ink-soft">{t("admin.taxon.descriptionField")}</span>
        <textarea className={INPUT} rows={4} data-testid="taxon-desc" value={desc} onChange={(e) => setDesc(e.target.value)} />
      </label>

      <label className="block text-sm">
        <span className="mb-1 block font-semibold text-ink-soft">{t("admin.taxon.tagsField")}</span>
        <input className={INPUT} data-testid="taxon-tags" value={tags} onChange={(e) => setTags(e.target.value)} />
      </label>

      <div className="text-sm">
        <span className="mb-1 block font-semibold text-ink-soft">{t("admin.taxon.imageField")}</span>
        {imageUrl && <img src={imageUrl} alt="" className="mb-2 h-24 w-full rounded-novel object-cover" />}
        <input type="file" accept="image/png,image/jpeg" data-testid="taxon-image" onChange={handleFile} />
        {uploading && <span className="ml-2 text-[11px] text-ink-soft">{t("admin.taxon.uploading")}</span>}
      </div>

      <fieldset className="space-y-2 rounded-novel border border-cream-deep p-3">
        <legend className="px-1 text-xs font-semibold text-ink-soft">{t("admin.taxon.seoHeading")}</legend>
        <label className="block text-sm">
          <span className="mb-1 block text-ink-soft">{t("admin.taxon.seoTitleField")}</span>
          <input className={INPUT} data-testid="taxon-seo-title" value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-ink-soft">{t("admin.taxon.seoDescriptionField")}</span>
          <textarea className={INPUT} rows={2} data-testid="taxon-seo-desc" value={seoDesc} onChange={(e) => setSeoDesc(e.target.value)} />
        </label>
        <div className="rounded-novel bg-cream px-3 py-2">
          <div className="text-[11px] text-ink-soft">{t("admin.taxon.seoPreviewLabel")}</div>
          <div className="truncate text-sm text-periwinkle">{seoTitle || name}</div>
          <div className="truncate text-[11px] text-emerald-700">novelexperience.be{urlPrefix}/{slug || "…"}</div>
          <div className="line-clamp-2 text-xs text-ink-soft">{seoDesc || desc}</div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" data-testid="taxon-noindex" checked={noindex} onChange={(e) => setNoindex(e.target.checked)} />
          {t("admin.taxon.noindexLabel")}
        </label>
      </fieldset>

      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="flex gap-2">
        <Button type="submit" variant="primary" size="sm" loading={saving} data-testid="taxon-submit">
          {t("admin.taxon.save")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t("admin.taxon.cancel")}
        </Button>
      </div>
    </form>
  );
}
