import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { renderWithProviders } from "../../test/render";
import { Seo } from "../Seo";

beforeEach(() => {
  document.head.querySelectorAll("[data-seo]").forEach((el) => el.remove());
  document.title = "";
});

describe("useSeo per-entity", () => {
  it("uses entity title + indexes when content present", () => {
    renderWithProviders(
      <Seo route="experienceDetail" path="/browse/category/adventurous"
           entity={{ title: "Adventurous date night", description: "Book it", image: "https://x/og.png", noindex: false }} />,
    );
    expect(document.title).toContain("Adventurous date night");
    const robots = document.head.querySelector('meta[name="robots"]');
    expect(robots?.getAttribute("content")).toBe("index,follow");
  });

  it("noindex when entity.noindex is true", () => {
    renderWithProviders(
      <Seo route="experienceDetail" path="/browse/category/thin"
           entity={{ title: null, description: null, image: null, noindex: true }} />,
    );
    const robots = document.head.querySelector('meta[name="robots"]');
    expect(robots?.getAttribute("content")).toBe("noindex,follow");
  });
});
