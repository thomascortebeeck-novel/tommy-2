import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { DOODLE_SCENES, DoodleHead, INK } from "../doodleScenes";

describe("doodleScenes", () => {
  it("provides 5 scenes for active_calm and handson_spectator, each rendering an aria-hidden svg", () => {
    for (const key of ["active_calm", "handson_spectator"] as const) {
      expect(DOODLE_SCENES[key]).toHaveLength(5);
      for (const SceneComp of DOODLE_SCENES[key]) {
        const { container, unmount } = render(<SceneComp />);
        const svg = container.querySelector("svg");
        expect(svg).not.toBeNull();
        expect(svg!.getAttribute("aria-hidden")).toBe("true");
        unmount();
      }
    }
  });

  it("every axis has exactly 5 scenes and each renders", () => {
    const keys = Object.keys(DOODLE_SCENES) as Array<keyof typeof DOODLE_SCENES>;
    expect(keys).toHaveLength(5);
    for (const key of keys) {
      expect(DOODLE_SCENES[key]).toHaveLength(5);
      for (const SceneComp of DOODLE_SCENES[key]) {
        const { container, unmount } = render(<SceneComp />);
        expect(container.querySelector("svg")).not.toBeNull();
        unmount();
      }
    }
  });

  it("DoodleHead draws a hairless head with a ? face by default", () => {
    const { container } = render(
      <svg>
        <DoodleHead cx={100} cy={80} />
      </svg>,
    );
    expect(container.querySelector("circle")).not.toBeNull();
    expect(container.textContent).toContain("?");
    expect(container.innerHTML).toContain(INK);
  });
});
