import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";
import React from "react";
import { useReveal } from "../hooks/useReveal";

function RevealTarget() {
  const [ref, revealed] = useReveal<HTMLElement>();
  return React.createElement("section", {
    ref,
    "data-revealed": String(revealed),
    "data-testid": "target",
  });
}

describe("useReveal", () => {
  describe("without IntersectionObserver (jsdom default)", () => {
    it("resolves revealed=true immediately so content is never hidden", () => {
      const { container } = render(React.createElement(RevealTarget));
      const section = container.querySelector("section")!;
      expect(section.dataset.revealed).toBe("true");
    });
  });

  describe("with prefers-reduced-motion: reduce", () => {
    beforeEach(() => {
      Object.defineProperty(window, "matchMedia", {
        writable: true,
        value: (query: string) => ({
          matches: query === "(prefers-reduced-motion: reduce)",
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }),
      });
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("resolves revealed=true immediately without waiting for scroll", () => {
      const { container } = render(React.createElement(RevealTarget));
      const section = container.querySelector("section")!;
      expect(section.dataset.revealed).toBe("true");
    });
  });

  describe("with IntersectionObserver available and no reduced-motion", () => {
    let ioCallback: IntersectionObserverCallback;
    const observeFn = vi.fn();
    const disconnectFn = vi.fn();

    beforeEach(() => {
      observeFn.mockClear();
      disconnectFn.mockClear();

      Object.defineProperty(window, "matchMedia", {
        writable: true,
        value: (query: string) => ({
          matches: false,
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }),
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.stubGlobal("IntersectionObserver", vi.fn().mockImplementation((cb: IntersectionObserverCallback) => {
        ioCallback = cb;
        return { observe: observeFn, disconnect: disconnectFn, unobserve: vi.fn(), takeRecords: () => [] };
      }));
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it("starts with revealed=false before the element enters the viewport", () => {
      const { container } = render(React.createElement(RevealTarget));
      const section = container.querySelector("section")!;
      expect(section.dataset.revealed).toBe("false");
    });

    it("calls observer.observe on the ref element", () => {
      const { container } = render(React.createElement(RevealTarget));
      const section = container.querySelector("section")!;
      expect(observeFn).toHaveBeenCalledWith(section);
    });

    it("becomes revealed when the element intersects the viewport", () => {
      const { container } = render(React.createElement(RevealTarget));
      act(() => {
        ioCallback(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          {} as IntersectionObserver
        );
      });
      const section = container.querySelector("section")!;
      expect(section.dataset.revealed).toBe("true");
    });

    it("stays unrevealed when the entry is not intersecting", () => {
      const { container } = render(React.createElement(RevealTarget));
      act(() => {
        ioCallback(
          [{ isIntersecting: false } as IntersectionObserverEntry],
          {} as IntersectionObserver
        );
      });
      const section = container.querySelector("section")!;
      expect(section.dataset.revealed).toBe("false");
    });

    it("disconnects the observer after the element reveals", () => {
      render(React.createElement(RevealTarget));
      act(() => {
        ioCallback(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          {} as IntersectionObserver
        );
      });
      expect(disconnectFn).toHaveBeenCalled();
    });
  });
});
