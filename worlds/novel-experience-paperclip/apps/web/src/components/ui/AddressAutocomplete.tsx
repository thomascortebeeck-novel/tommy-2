import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

/**
 * Home-address field with Google Places autocomplete (operator 2026-07-22).
 * Places is an ENHANCEMENT, never a dependency: without VITE_MAPS_API_KEY (or
 * when the script fails — offline, ad-blocker, quota) this renders as a plain
 * required text input and the value simply carries no coordinates. The API
 * treats missing coords as "keep the Antwerp-center default" for distance.
 */

export interface AddressValue {
  address: string;
  /** Set only when the guest picked a Places suggestion (geocoded). */
  lat: number | null;
  lng: number | null;
}

/** The slice of the Places JS API this component touches. */
interface PlacesAutocomplete {
  addListener(eventName: "place_changed", handler: () => void): void;
  getPlace(): {
    formatted_address?: string;
    geometry?: { location?: { lat(): number; lng(): number } };
  };
}
interface PlacesLibrary {
  Autocomplete: new (input: HTMLInputElement, opts: Record<string, unknown>) => PlacesAutocomplete;
}
interface MapsWindow {
  google?: { maps?: { importLibrary?: (name: string) => Promise<unknown> } };
  __novelMapsInit?: () => void;
}

/** One script per page — every consumer shares the same in-flight promise. */
let placesPromise: Promise<PlacesLibrary> | null = null;

function loadPlaces(key: string, language: string): Promise<PlacesLibrary> {
  if (placesPromise) return placesPromise;
  placesPromise = new Promise<PlacesLibrary>((resolve, reject) => {
    const w = window as unknown as MapsWindow;
    const finish = () => {
      const importLibrary = w.google?.maps?.importLibrary;
      if (!importLibrary) {
        reject(new Error("maps_unavailable"));
        return;
      }
      importLibrary("places").then((lib) => resolve(lib as PlacesLibrary), reject);
    };
    if (w.google?.maps?.importLibrary) {
      finish();
      return;
    }
    w.__novelMapsInit = finish;
    const script = document.createElement("script");
    const lang = language.startsWith("nl") ? "nl" : "en";
    script.src =
      `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}` +
      `&v=weekly&loading=async&language=${lang}&region=BE&callback=__novelMapsInit`;
    script.async = true;
    script.onerror = () => reject(new Error("maps_script_failed"));
    document.head.appendChild(script);
  });
  // A failed load must not poison later mounts (e.g. flaky network) — retryable.
  placesPromise.catch(() => {
    placesPromise = null;
  });
  return placesPromise;
}

export function AddressAutocomplete({
  value,
  onChange,
  className,
}: {
  value: AddressValue;
  onChange: (v: AddressValue) => void;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  // The Places listener fires outside React's lifecycle — always call the
  // freshest onChange, never a stale closure from the mount render.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const key = (import.meta.env.VITE_MAPS_API_KEY as string | undefined) ?? "";

  useEffect(() => {
    if (!key || !inputRef.current) return;
    let cancelled = false;
    void loadPlaces(key, i18n.language)
      .then((places) => {
        if (cancelled || !inputRef.current) return;
        const autocomplete = new places.Autocomplete(inputRef.current, {
          componentRestrictions: { country: "be" },
          fields: ["formatted_address", "geometry.location"],
          types: ["geocode"],
        });
        autocomplete.addListener("place_changed", () => {
          const place = autocomplete.getPlace();
          const location = place.geometry?.location;
          onChangeRef.current({
            address: place.formatted_address ?? inputRef.current?.value ?? "",
            lat: location ? location.lat() : null,
            lng: location ? location.lng() : null,
          });
        });
      })
      .catch(() => {
        /* plain-input fallback — nothing to do */
      });
    return () => {
      cancelled = true;
    };
    // i18n.language intentionally not a dep: the script loads once per page.
  }, [key]);

  return (
    <input
      ref={inputRef}
      type="text"
      value={value.address}
      // Typing invalidates a previously geocoded pick — coords must never
      // outlive the address text they belong to.
      onChange={(e) => onChange({ address: e.target.value, lat: null, lng: null })}
      placeholder={t("book.addressPlaceholder")}
      autoComplete="street-address"
      maxLength={300}
      className={className ?? "form-input"}
      data-testid="address-input"
    />
  );
}
