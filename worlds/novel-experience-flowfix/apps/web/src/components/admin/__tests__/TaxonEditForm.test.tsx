import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";

vi.mock("../../../lib/api", () => ({ api: { postRaw: vi.fn() } }));

import { TaxonEditForm } from "../TaxonEditForm";

describe("TaxonEditForm", () => {
  beforeEach(() => vi.clearAllMocks());

  it("submits a draft built from the fields", () => {
    const onSubmit = vi.fn();
    renderWithProviders(
      <TaxonEditForm
        mode="create" initial={null} urlPrefix="/browse/category"
        saving={false} onSubmit={onSubmit} onCancel={() => {}}
      />,
    );
    fireEvent.change(screen.getByTestId("taxon-key"), { target: { value: "cozy" } });
    fireEvent.change(screen.getByTestId("taxon-name"), { target: { value: "Cozy" } });
    fireEvent.click(screen.getByTestId("taxon-submit"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const draft = onSubmit.mock.calls[0]![0];
    expect(draft).toMatchObject({ key: "cozy", nameEn: "Cozy", slug: "cozy" });
  });

  it("switches the edited language with the NL/EN toggle", () => {
    const onSubmit = vi.fn();
    renderWithProviders(
      <TaxonEditForm
        mode="create" initial={null} urlPrefix="/browse/category"
        saving={false} onSubmit={onSubmit} onCancel={() => {}}
      />,
    );
    fireEvent.change(screen.getByTestId("taxon-name"), { target: { value: "Cozy" } });
    fireEvent.click(screen.getByTestId("taxon-lang-nl"));
    fireEvent.change(screen.getByTestId("taxon-name"), { target: { value: "Knus" } });
    fireEvent.change(screen.getByTestId("taxon-key"), { target: { value: "cozy" } });
    fireEvent.click(screen.getByTestId("taxon-submit"));
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ nameEn: "Cozy", nameNl: "Knus" });
  });
});
