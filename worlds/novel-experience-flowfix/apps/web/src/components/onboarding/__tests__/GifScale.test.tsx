import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { GifScale } from "../GifScale";
import { GIF_SCENES, STOCK_SCENES, gifSrc } from "../gifScenes";

const props = {
  axisKey: "active_calm" as const,
  question: "Hoe mag de avond voelen?",
  poleL: "Chill",
  poleR: "Avontuurlijk",
  copy: ["c0", "c1", "c2", "c3", "c4"],
  value: 0,
  onChange: vi.fn(),
};

describe("gifScenes", () => {
  it("provides exactly 5 self-hosted meme loops per axis (the default set)", () => {
    const keys = Object.keys(GIF_SCENES);
    expect(keys).toHaveLength(5);
    for (const key of keys as Array<keyof typeof GIF_SCENES>) {
      expect(GIF_SCENES[key]).toHaveLength(5);
      GIF_SCENES[key].forEach((scene, i) => {
        // File path encodes set + axis + 1-based position; keeps assets auditable.
        expect(scene.id).toBe(`memes/${key}-${i + 1}.webp`);
        // Provenance must record the original GIPHY media id.
        expect(scene.source).toMatch(/^giphy:[A-Za-z0-9]+$/);
        // Self-hosted only — never a third-party CDN at runtime.
        expect(gifSrc(scene.id)).toMatch(
          /^https:\/\/storage\.googleapis\.com\/novel-experience-c405f-novel-prod-assets\/prod\/onboarding\/memes\//,
        );
      });
    }
  });

  it("keeps the licensed stock set (?variant=stock fallback) complete and self-hosted", () => {
    const keys = Object.keys(STOCK_SCENES);
    expect(keys).toHaveLength(5);
    for (const key of keys as Array<keyof typeof STOCK_SCENES>) {
      expect(STOCK_SCENES[key]).toHaveLength(5);
      STOCK_SCENES[key].forEach((scene, i) => {
        expect(scene.id).toBe(`${key}-${i + 1}.webp`);
        expect(scene.source).toMatch(/^pexels:.+-\d+$/);
      });
    }
  });
});

describe("GifScale", () => {
  it("mirrors DoodleScale semantics: 5 radios named by copy, value mapping", () => {
    const onChange = vi.fn();
    render(<GifScale {...props} onChange={onChange} />);
    expect(screen.getAllByRole("radio")).toHaveLength(5);
    expect(screen.getByRole("radio", { name: "c2" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "c4" }));
    expect(onChange).toHaveBeenCalledWith(1);
  });

  it("shows the active GIF uncropped (object-contain) for the current position", () => {
    render(<GifScale {...props} value={-1} />);
    const active = screen.getByTestId("gif-active");
    expect(active.getAttribute("src")).toBe(gifSrc(GIF_SCENES.active_calm[0]!.id));
    expect(active.className).toContain("object-contain");
  });
});
