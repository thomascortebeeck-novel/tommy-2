import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { DoodleScale, POSITION_VALUES } from "../DoodleScale";

const props = {
  axisKey: "active_calm" as const,
  question: "Hoe mag de avond voelen?",
  poleL: "Chill",
  poleR: "Avontuurlijk",
  copy: ["c0", "c1", "c2", "c3", "c4"],
  value: 0,
  onChange: vi.fn(),
};

describe("DoodleScale", () => {
  it("maps positions to the five axis values", () => {
    expect(POSITION_VALUES).toEqual([-1, -0.5, 0, 0.5, 1]);
  });

  it("renders 5 radios named by copy, middle one checked for value 0", () => {
    render(<DoodleScale {...props} />);
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(5);
    expect(screen.getByRole("radio", { name: "c2" })).toBeChecked();
  });

  it("emits the mapped axis value when a position is chosen", () => {
    const onChange = vi.fn();
    render(<DoodleScale {...props} onChange={onChange} />);
    fireEvent.click(screen.getByRole("radio", { name: "c4" }));
    expect(onChange).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole("radio", { name: "c0" }));
    expect(onChange).toHaveBeenCalledWith(-1);
  });

  it("shows the caption for the current position and marks only that scene active", () => {
    const { container } = render(<DoodleScale {...props} value={0.5} />);
    expect(screen.getByTestId("doodle-caption").textContent).toBe("c3");
    expect(container.querySelectorAll(".doodle-state.on")).toHaveLength(1);
  });

  it("exposes the question as the group legend", () => {
    render(<DoodleScale {...props} />);
    expect(screen.getByRole("group", { name: "Hoe mag de avond voelen?" })).toBeInTheDocument();
  });
});
