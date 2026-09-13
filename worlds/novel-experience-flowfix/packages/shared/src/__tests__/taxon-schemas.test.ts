import { describe, expect, it } from "vitest";
import {
  TaxonCreate,
  TaxonUpdate,
  CategoryCreate,
  FoodTypeCreate,
  ThemeCreate,
} from "../schemas";

describe("TaxonCreate", () => {
  const valid = {
    key: "adventurous",
    slug: "adventurous",
    nameNl: "Avontuurlijk",
    nameEn: "Adventurous",
    tags: ["hands-on", "outdoorsy"],
  };

  it("accepts a minimal valid taxon and applies defaults", () => {
    const parsed = TaxonCreate.parse(valid);
    expect(parsed.tags).toEqual(["hands-on", "outdoorsy"]);
    expect(parsed.sortOrder).toBe(0);
    expect(parsed.noindex).toBeUndefined();
  });

  it("rejects a non-kebab slug", () => {
    expect(TaxonCreate.safeParse({ ...valid, slug: "Not A Slug" }).success).toBe(false);
  });

  it("requires both language names", () => {
    expect(TaxonCreate.safeParse({ ...valid, nameEn: "" }).success).toBe(false);
    expect(TaxonCreate.safeParse({ ...valid, nameNl: "" }).success).toBe(false);
  });

  it("accepts a null description (nullable)", () => {
    expect(TaxonCreate.safeParse({ ...valid, descriptionNl: null }).success).toBe(true);
  });

  it("Category/FoodType create aliases share the shape", () => {
    expect(CategoryCreate.safeParse(valid).success).toBe(true);
    expect(FoodTypeCreate.safeParse(valid).success).toBe(true);
  });
});

describe("TaxonUpdate", () => {
  it("allows a partial update and omits key/slug", () => {
    const parsed = TaxonUpdate.parse({ nameEn: "New name", active: false });
    expect(parsed.nameEn).toBe("New name");
    expect(parsed.active).toBe(false);
    expect("slug" in parsed).toBe(false);
  });
});

describe("ThemeCreate (extended)", () => {
  it("accepts the new bilingual + SEO fields", () => {
    const parsed = ThemeCreate.parse({
      name: "Midnight Jazz",
      slug: "midnight-jazz",
      description: "NL copy",
      descriptionEn: "EN copy",
      imageUrl: "https://cdn.example.com/x.png",
      seoTitleEn: "Midnight Jazz date night",
      noindex: true,
    });
    expect(parsed.descriptionEn).toBe("EN copy");
    expect(parsed.noindex).toBe(true);
  });
});
