import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Button } from "../ui/Button";
import { Tag } from "../ui/Tag";
import { QueryError } from "../ui/QueryError";
import { Skeleton } from "../ui/Skeleton";
import { TaxonEditForm, type TaxonDraft } from "./TaxonEditForm";

type SubKey = "activity-categories" | "food-types";

interface TaxonItem {
  key: string;
  slug: string;
  nameNl: string;
  nameEn: string;
  descriptionNl: string | null;
  descriptionEn: string | null;
  tags: string[];
  imageAssetId: string | null;
  imageUrl: string | null;
  seoTitleNl: string | null;
  seoTitleEn: string | null;
  seoDescriptionNl: string | null;
  seoDescriptionEn: string | null;
  ogImageUrl: string | null;
  noindex: boolean;
  active: boolean;
  associatedCount: number;
  categoryId?: number;
  foodTypeId?: number;
}

interface ResourceCfg {
  sub: SubKey;
  endpoint: string;   // "/admin/activity-categories"
  urlPrefix: string;  // "/browse/category"
  idOf: (it: TaxonItem) => number;
}

// Each resource's idOf is only called on items from its matching endpoint: activity-categories always have categoryId, food-types always have foodTypeId.
const RESOURCES: Record<SubKey, ResourceCfg> = {
  "activity-categories": {
    sub: "activity-categories",
    endpoint: "/admin/activity-categories",
    urlPrefix: "/browse/category",
    idOf: (it) => it.categoryId!,
  },
  "food-types": {
    sub: "food-types",
    endpoint: "/admin/food-types",
    urlPrefix: "/browse/food_type",
    idOf: (it) => it.foodTypeId!,
  },
};

function draftToBody(d: TaxonDraft, includeKeySlug: boolean) {
  const base = {
    nameNl: d.nameNl, nameEn: d.nameEn,
    descriptionNl: d.descriptionNl || null, descriptionEn: d.descriptionEn || null,
    tags: d.tags, imageAssetId: d.imageAssetId, imageUrl: d.imageUrl,
    seoTitleNl: d.seoTitleNl || null, seoTitleEn: d.seoTitleEn || null,
    seoDescriptionNl: d.seoDescriptionNl || null, seoDescriptionEn: d.seoDescriptionEn || null,
    ogImageUrl: d.ogImageUrl, noindex: d.noindex,
  };
  return includeKeySlug ? { ...base, key: d.key, slug: d.slug } : base;
}

function ResourcePanel({ cfg }: { cfg: ResourceCfg }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<TaxonItem | null | "new">(null);
  const [error, setError] = useState<string | null>(null);

  const listQuery = useQuery<{ items: TaxonItem[] }>({
    queryKey: ["admin", cfg.sub],
    queryFn: () => api.get(cfg.endpoint),
  });

  const saveMutation = useMutation<unknown, Error, TaxonDraft>({
    mutationFn: (draft) => {
      if (editing === "new") return api.post(cfg.endpoint, draftToBody(draft, true));
      return api.patch(`${cfg.endpoint}/${cfg.idOf(editing as TaxonItem)}`, draftToBody(draft, false));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", cfg.sub] });
      setEditing(null);
      setError(null);
    },
    onError: (err) =>
      setError(err.message.includes("slug_taken") ? t("admin.taxon.slugTaken") : t("admin.taxon.saveError")),
  });

  const archiveMutation = useMutation<unknown, Error, number>({
    mutationFn: (id) => api.delete(`${cfg.endpoint}/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", cfg.sub] }),
  });
  const restoreMutation = useMutation<unknown, Error, number>({
    mutationFn: (id) => api.patch(`${cfg.endpoint}/${id}`, { active: true }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", cfg.sub] }),
  });

  if (listQuery.isLoading) {
    return (
      <div role="status" className="space-y-2">
        <Skeleton radius="md" className="h-12 w-full" />
        <Skeleton radius="md" className="h-12 w-full" />
      </div>
    );
  }
  if (listQuery.isError) return <QueryError onRetry={() => void listQuery.refetch()} />;

  const items = listQuery.data?.items ?? [];

  if (editing !== null) {
    const initial: Partial<TaxonDraft> | null =
      editing === "new" ? null : {
        key: editing.key, slug: editing.slug,
        nameNl: editing.nameNl, nameEn: editing.nameEn,
        descriptionNl: editing.descriptionNl ?? "", descriptionEn: editing.descriptionEn ?? "",
        tags: editing.tags,
        imageAssetId: editing.imageAssetId, imageUrl: editing.imageUrl,
        seoTitleNl: editing.seoTitleNl ?? "", seoTitleEn: editing.seoTitleEn ?? "",
        seoDescriptionNl: editing.seoDescriptionNl ?? "", seoDescriptionEn: editing.seoDescriptionEn ?? "",
        ogImageUrl: editing.ogImageUrl, noindex: editing.noindex,
      };
    return (
      <TaxonEditForm
        mode={editing === "new" ? "create" : "edit"}
        initial={initial}
        urlPrefix={cfg.urlPrefix}
        saving={saveMutation.isPending}
        error={error}
        onSubmit={(d) => saveMutation.mutate(d)}
        onCancel={() => { setEditing(null); setError(null); }}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="primary" size="sm" onClick={() => setEditing("new")}>+ {t("admin.categories.newItem")}</Button>
      </div>
      {items.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink-soft">{t("admin.categories.empty")}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((it) => (
            <li key={cfg.idOf(it)} className="flex items-center gap-3 rounded-novel border border-cream-deep bg-white p-3">
              {it.imageUrl && <img src={it.imageUrl} alt="" className="h-10 w-10 rounded-novel object-cover" />}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-ink">{it.nameEn}</span>
                  {it.nameNl && it.nameNl !== it.nameEn && (
                    <span className="text-ink-soft">/ {it.nameNl}</span>
                  )}
                  {!it.active && <Tag>{t("admin.categories.archived")}</Tag>}
                </div>
                <div className="text-[11px] text-ink-soft">{t("admin.categories.count", { count: it.associatedCount })}</div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setEditing(it)}>{t("admin.categories.edit")}</Button>
              {it.active ? (
                <Button variant="ghost" size="sm" className="text-red-500" onClick={() => archiveMutation.mutate(cfg.idOf(it))}>
                  {t("admin.categories.archive")}
                </Button>
              ) : (
                <Button variant="ghost" size="sm" className="text-green-600" onClick={() => restoreMutation.mutate(cfg.idOf(it))}>
                  {t("admin.categories.restore")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CategoriesTab(): JSX.Element {
  const { t } = useTranslation();
  const [sub, setSub] = useState<SubKey>("activity-categories");

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-soft">{t("admin.categories.subtitle")}</p>
      <nav role="tablist" aria-label={t("admin.categories.subTabs")} className="flex gap-1 border-b border-cream-deep">
        {(["activity-categories", "food-types"] as const).map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={sub === s}
            id={`categories-subtab-${s}`}
            data-testid={`categories-subtab-${s}`}
            className={`px-4 py-2 text-sm font-semibold rounded-t-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle ${
              sub === s ? "bg-white border border-b-white border-cream-deep text-ink -mb-px" : "text-ink-soft hover:text-ink"
            }`}
            onClick={() => setSub(s)}
          >
            {t(`admin.categories.sub.${s}`)}
          </button>
        ))}
      </nav>
      <div role="tabpanel" aria-labelledby={`categories-subtab-${sub}`}>
        <ResourcePanel key={sub} cfg={RESOURCES[sub]} />
      </div>
    </div>
  );
}
