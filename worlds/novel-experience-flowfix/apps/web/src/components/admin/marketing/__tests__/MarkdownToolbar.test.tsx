/**
 * MarkdownInsertToolbar unit tests (marketing-email-ux spec §2).
 *
 * `spliceAtCaret` is tested directly as a pure function (text + selection in,
 * text + caret out). The component tests mount a small Harness pairing the
 * toolbar with a real controlled <textarea> (the toolbar reads selection off
 * the DOM ref, so it needs a real element, not a mock) and drive it via
 * fireEvent, following the EmailTemplatesPanel.test.tsx mocking pattern for
 * the api client.
 */
import React, { useRef, useState } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { spliceAtCaret, MarkdownInsertToolbar } from "../MarkdownToolbar";

vi.mock("../../../../lib/api", () => ({
  api: { postRaw: vi.fn() },
}));

import { api } from "../../../../lib/api";

const mockPostRaw = api.postRaw as ReturnType<typeof vi.fn>;

describe("spliceAtCaret", () => {
  it("inserts at a collapsed caret and places the caret after the insert by default", () => {
    expect(spliceAtCaret("Hello world", 5, 5, "!!!")).toEqual({
      text: "Hello!!! world",
      start: 8,
      end: 8,
    });
  });

  it("replaces a selection with the insert text", () => {
    expect(spliceAtCaret("Hello world", 6, 11, "there")).toEqual({
      text: "Hello there",
      start: 11,
      end: 11,
    });
  });

  it("supports selectOffsets to select a hole inside the inserted snippet", () => {
    const result = spliceAtCaret("", 0, 0, "[text](url)", [1, 5]);
    expect(result.text).toBe("[text](url)");
    expect(result.start).toBe(1);
    expect(result.end).toBe(5);
  });

  it("inserts into the middle of existing text at an arbitrary caret position", () => {
    expect(spliceAtCaret("ab", 1, 1, "- ")).toEqual({ text: "a- b", start: 3, end: 3 });
  });
});

function Harness({
  lang = "nl" as const,
  initial = "",
}: {
  lang?: "nl" | "en";
  initial?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(initial);
  return (
    <div>
      <MarkdownInsertToolbar
        lang={lang}
        textareaRef={ref}
        value={value}
        onChange={setValue}
        testIdPrefix="nl"
      />
      <textarea ref={ref} data-testid="body-textarea" value={value} onChange={(e) => setValue(e.target.value)} />
    </div>
  );
}

describe("MarkdownInsertToolbar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("Bold button inserts ** markers at the caret", () => {
    renderWithProviders(<Harness />);
    fireEvent.click(screen.getByTestId("nl-toolbar-bold"));
    expect((screen.getByTestId("body-textarea") as HTMLTextAreaElement).value).toBe("****");
  });

  it("Italic button inserts _ markers at the caret", () => {
    renderWithProviders(<Harness />);
    fireEvent.click(screen.getByTestId("nl-toolbar-italic"));
    expect((screen.getByTestId("body-textarea") as HTMLTextAreaElement).value).toBe("__");
  });

  it("Heading button inserts a ## prefix", () => {
    renderWithProviders(<Harness />);
    fireEvent.click(screen.getByTestId("nl-toolbar-heading"));
    expect((screen.getByTestId("body-textarea") as HTMLTextAreaElement).value).toBe("## ");
  });

  it("Bullet list button inserts a - prefix", () => {
    renderWithProviders(<Harness />);
    fireEvent.click(screen.getByTestId("nl-toolbar-bullet-list"));
    expect((screen.getByTestId("body-textarea") as HTMLTextAreaElement).value).toBe("- ");
  });

  it("Link button inserts [text](url) markdown", () => {
    renderWithProviders(<Harness />);
    fireEvent.click(screen.getByTestId("nl-toolbar-link"));
    expect((screen.getByTestId("body-textarea") as HTMLTextAreaElement).value).toBe("[text](url)");
  });

  it("inserts at the current caret position, not always at the end", () => {
    renderWithProviders(<Harness initial="ab" />);
    const textarea = screen.getByTestId("body-textarea") as HTMLTextAreaElement;
    textarea.setSelectionRange(1, 1);
    fireEvent.click(screen.getByTestId("nl-toolbar-bullet-list"));
    expect(textarea.value).toBe("a- b");
  });

  describe("variable picker", () => {
    it("inserts {{token}} at the caret when a variable is picked", () => {
      renderWithProviders(<Harness lang="nl" />);
      fireEvent.change(screen.getByTestId("nl-toolbar-variable"), { target: { value: "last_name" } });
      expect((screen.getByTestId("body-textarea") as HTMLTextAreaElement).value).toBe("{{last_name}}");
    });

    it("shows Dutch labels for lang=nl", () => {
      renderWithProviders(<Harness lang="nl" />);
      expect(screen.getByRole("option", { name: "Achternaam" })).toBeInTheDocument();
    });

    it("shows English labels for lang=en", () => {
      renderWithProviders(<Harness lang="en" />);
      expect(screen.getByRole("option", { name: "Last name" })).toBeInTheDocument();
    });
  });

  describe("image upload", () => {
    it("uploads the picked file to /admin/media and inserts markdown with the returned url", async () => {
      mockPostRaw.mockResolvedValueOnce({
        asset: { id: "1", url: "https://cdn.example.com/a.png", mime: "image/png" },
      });
      renderWithProviders(<Harness />);
      fireEvent.click(screen.getByTestId("nl-toolbar-image"));
      const file = new File(["x"], "a.png", { type: "image/png" });
      const input = screen.getByTestId("nl-toolbar-file-input") as HTMLInputElement;
      fireEvent.change(input, { target: { files: [file] } });

      await waitFor(() => {
        expect((screen.getByTestId("body-textarea") as HTMLTextAreaElement).value).toContain(
          "https://cdn.example.com/a.png",
        );
      });
      expect(mockPostRaw).toHaveBeenCalledWith("/admin/media", file, "image/png");
      expect((screen.getByTestId("body-textarea") as HTMLTextAreaElement).value).toMatch(/^!\[.*\]\(https/);
    });

    it("shows an inline error and does not insert anything on a 415 unsupported type response", async () => {
      mockPostRaw.mockRejectedValueOnce(new Error('API 415: {"error":"unsupported_media_type"}'));
      renderWithProviders(<Harness />);
      fireEvent.click(screen.getByTestId("nl-toolbar-image"));
      const file = new File(["x"], "a.png", { type: "image/png" });
      fireEvent.change(screen.getByTestId("nl-toolbar-file-input"), { target: { files: [file] } });

      await waitFor(() => {
        expect(screen.getByText("That file type is not supported. Use a JPEG or PNG image.")).toBeInTheDocument();
      });
      expect((screen.getByTestId("body-textarea") as HTMLTextAreaElement).value).toBe("");
    });

    it("shows an inline error on a 413 too-large response", async () => {
      mockPostRaw.mockRejectedValueOnce(new Error("API 413: {}"));
      renderWithProviders(<Harness />);
      fireEvent.click(screen.getByTestId("nl-toolbar-image"));
      const file = new File(["x"], "a.png", { type: "image/png" });
      fireEvent.change(screen.getByTestId("nl-toolbar-file-input"), { target: { files: [file] } });

      await waitFor(() => {
        expect(screen.getByText("That file is too large.")).toBeInTheDocument();
      });
    });
  });

  describe("linked image", () => {
    it("uploads the file then prompts for a destination URL and inserts a linked image", async () => {
      mockPostRaw.mockResolvedValueOnce({
        asset: { id: "1", url: "https://cdn.example.com/b.png", mime: "image/png" },
      });
      const promptSpy = vi.spyOn(window, "prompt").mockReturnValue("https://novel-experience.com/book");
      renderWithProviders(<Harness />);
      fireEvent.click(screen.getByTestId("nl-toolbar-linked-image"));
      const file = new File(["x"], "b.png", { type: "image/png" });
      fireEvent.change(screen.getByTestId("nl-toolbar-file-input"), { target: { files: [file] } });

      await waitFor(() => {
        expect((screen.getByTestId("body-textarea") as HTMLTextAreaElement).value).toContain(
          "https://cdn.example.com/b.png",
        );
      });
      const value = (screen.getByTestId("body-textarea") as HTMLTextAreaElement).value;
      expect(value).toBe("[![image](https://cdn.example.com/b.png)](https://novel-experience.com/book)");
      promptSpy.mockRestore();
    });

    it("falls back to a plain image insert when the URL prompt is cancelled", async () => {
      mockPostRaw.mockResolvedValueOnce({
        asset: { id: "1", url: "https://cdn.example.com/c.png", mime: "image/png" },
      });
      const promptSpy = vi.spyOn(window, "prompt").mockReturnValue(null);
      renderWithProviders(<Harness />);
      fireEvent.click(screen.getByTestId("nl-toolbar-linked-image"));
      const file = new File(["x"], "c.png", { type: "image/png" });
      fireEvent.change(screen.getByTestId("nl-toolbar-file-input"), { target: { files: [file] } });

      await waitFor(() => {
        expect((screen.getByTestId("body-textarea") as HTMLTextAreaElement).value).toContain(
          "https://cdn.example.com/c.png",
        );
      });
      expect((screen.getByTestId("body-textarea") as HTMLTextAreaElement).value).toBe(
        "![image](https://cdn.example.com/c.png)",
      );
      promptSpy.mockRestore();
    });
  });

  describe("video", () => {
    it("inserts a plain text link to the video URL when no thumbnail is added", () => {
      const promptSpy = vi.spyOn(window, "prompt").mockReturnValue("https://youtu.be/abc");
      const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
      renderWithProviders(<Harness />);
      fireEvent.click(screen.getByTestId("nl-toolbar-video"));
      expect((screen.getByTestId("body-textarea") as HTMLTextAreaElement).value).toBe(
        "[Watch the video](https://youtu.be/abc)",
      );
      promptSpy.mockRestore();
      confirmSpy.mockRestore();
    });

    it("does nothing when the video URL prompt is cancelled", () => {
      const promptSpy = vi.spyOn(window, "prompt").mockReturnValue(null);
      renderWithProviders(<Harness />);
      fireEvent.click(screen.getByTestId("nl-toolbar-video"));
      expect((screen.getByTestId("body-textarea") as HTMLTextAreaElement).value).toBe("");
      promptSpy.mockRestore();
    });

    it("uploads a thumbnail and links it to the video URL when the admin opts in", async () => {
      mockPostRaw.mockResolvedValueOnce({
        asset: { id: "1", url: "https://cdn.example.com/thumb.png", mime: "image/png" },
      });
      const promptSpy = vi.spyOn(window, "prompt").mockReturnValue("https://youtu.be/abc");
      const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
      renderWithProviders(<Harness />);
      fireEvent.click(screen.getByTestId("nl-toolbar-video"));
      const file = new File(["x"], "thumb.png", { type: "image/png" });
      fireEvent.change(screen.getByTestId("nl-toolbar-file-input"), { target: { files: [file] } });

      await waitFor(() => {
        expect((screen.getByTestId("body-textarea") as HTMLTextAreaElement).value).toBe(
          "[![watch](https://cdn.example.com/thumb.png)](https://youtu.be/abc)",
        );
      });
      promptSpy.mockRestore();
      confirmSpy.mockRestore();
    });
  });
});
