import React, { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Filter,
  RotateCcw,
  Square,
  X,
} from "lucide-react";

export type ContentSortField = "RELEASE_DATE" | "ALPHABETICAL" | "TMDB_RATING";
export type SortDirection = "ASC" | "DESC";

export interface ContentFilterState {
  yearFrom: number | null;
  yearTo: number | null;
  minRating: number | null;
  categories: string[];
}

export interface SortFilterState {
  sortField: ContentSortField;
  direction: SortDirection;
  filter: ContentFilterState;
}

export const DEFAULT_SORT_FILTER_STATE: SortFilterState = {
  sortField: "RELEASE_DATE",
  direction: "DESC",
  filter: {
    yearFrom: null,
    yearTo: null,
    minRating: null,
    categories: [],
  },
};

const SORT_FIELDS: Array<{ id: ContentSortField; label: string }> = [
  { id: "RELEASE_DATE", label: "Data di uscita" },
  { id: "ALPHABETICAL", label: "A-Z" },
  { id: "TMDB_RATING", label: "Voto TMDB" },
];

function normalizeFilter(filter: ContentFilterState): ContentFilterState {
  if (
    filter.yearFrom != null &&
    filter.yearTo != null &&
    filter.yearFrom > filter.yearTo
  ) {
    return {
      ...filter,
      yearFrom: filter.yearTo,
      yearTo: filter.yearFrom,
    };
  }
  return filter;
}

function getActiveFilterCount(filter: ContentFilterState): number {
  return (
    (filter.yearFrom != null ? 1 : 0) +
    (filter.yearTo != null ? 1 : 0) +
    (filter.minRating != null ? 1 : 0) +
    (filter.categories.length > 0 ? 1 : 0)
  );
}

export interface ContentSortFilterBarProps {
  state: SortFilterState;
  onStateChange: (next: SortFilterState) => void;
  availableCategories?: string[];
  showCategoryFilter?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const ContentSortFilterBar: React.FC<ContentSortFilterBarProps> = ({
  state,
  onStateChange,
  availableCategories = [],
  showCategoryFilter = false,
  className = "",
  style,
}) => {
  const [showFilters, setShowFilters] = useState(false);
  const [showCatDropdown, setShowCatDropdown] = useState(false);

  const activeCount = getActiveFilterCount(state.filter);
  const isFilterActive = activeCount > 0;
  const currentYear = new Date().getFullYear();

  const pillStyle = (active: boolean): React.CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 14px",
    borderRadius: 9999,
    border: "none",
    background: active ? "rgba(var(--accent-rgb), 0.22)" : "var(--glass-fill)",
    color: active ? "var(--text-primary)" : "var(--text-secondary)",
    fontFamily: "var(--font-body)",
    fontSize: 13,
    fontWeight: active ? 700 : 500,
    cursor: "pointer",
  });

  return (
    <div
      className={className}
      style={{
        width: "100%",
        display: "flex",
        flexDirection: "column",
        ...style,
      }}
    >
      {/* Top Bar */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 10,
        }}
      >
        <span
          style={{
            fontFamily: "var(--font-body)",
            fontSize: 13,
            fontWeight: 500,
            color: "var(--text-tertiary)",
            marginRight: 2,
          }}
        >
          Ordina:
        </span>

        {SORT_FIELDS.map((field) => {
          const selected = state.sortField === field.id;
          return (
            <button
              key={field.id}
              type="button"
              onClick={() =>
                onStateChange({
                  ...state,
                  sortField: field.id,
                  direction: field.id === "ALPHABETICAL" ? "ASC" : "DESC",
                })
              }
              className={`glass-surface tv-focus-pill ${
                selected ? "glass-accent-border" : ""
              }`}
              style={pillStyle(selected)}
            >
              {field.label}
            </button>
          );
        })}

        {/* Direction Toggle */}
        <button
          type="button"
          onClick={() =>
            onStateChange({
              ...state,
              direction: state.direction === "ASC" ? "DESC" : "ASC",
            })
          }
          className="glass-surface tv-focus-pill"
          style={{
            ...pillStyle(false),
            color: "var(--text-primary)",
            padding: "8px 12px",
          }}
        >
          {state.direction === "ASC" ? (
            <ArrowUp size={16} color="var(--accent)" />
          ) : (
            <ArrowDown size={16} color="var(--accent)" />
          )}
          <span>{state.direction === "ASC" ? "Cresc." : "Decresc."}</span>
        </button>

        {/* Filter Toggle */}
        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          className={`glass-surface tv-focus-pill ${
            showFilters || activeCount > 0 ? "glass-accent-border" : ""
          }`}
          style={{
            ...pillStyle(showFilters),
            color: "var(--text-primary)",
            padding: "8px 12px",
          }}
        >
          <Filter
            size={16}
            color={
              activeCount > 0 || showFilters
                ? "var(--accent)"
                : "var(--text-secondary)"
            }
          />
          <span>{activeCount > 0 ? `Filtri (${activeCount})` : "Filtri"}</span>
        </button>
      </div>

      {/* Expandable Filter Panel */}
      {showFilters && (
        <div
          className="glass-card"
          style={{
            marginTop: 12,
            padding: 16,
            background: "var(--glass-fill-strong)",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          <div
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 13,
              fontWeight: 700,
              color: "var(--text-primary)",
            }}
          >
            Filtra risultati
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 24,
            }}
          >
            <StepperControl
              label="Anno da"
              valueText={state.filter.yearFrom?.toString() ?? "Qualsiasi"}
              onDecrease={() => {
                const base =
                  state.filter.yearFrom ?? state.filter.yearTo ?? currentYear;
                onStateChange({
                  ...state,
                  filter: normalizeFilter({
                    ...state.filter,
                    yearFrom: Math.max(1900, base - 1),
                  }),
                });
              }}
              onIncrease={() => {
                const base =
                  state.filter.yearFrom ??
                  state.filter.yearTo ??
                  currentYear - 1;
                onStateChange({
                  ...state,
                  filter: normalizeFilter({
                    ...state.filter,
                    yearFrom: Math.min(currentYear + 1, base + 1),
                  }),
                });
              }}
            />

            <StepperControl
              label="Anno a"
              valueText={state.filter.yearTo?.toString() ?? "Qualsiasi"}
              onDecrease={() => {
                const base =
                  state.filter.yearTo ?? state.filter.yearFrom ?? currentYear;
                onStateChange({
                  ...state,
                  filter: normalizeFilter({
                    ...state.filter,
                    yearTo: Math.max(1900, base - 1),
                  }),
                });
              }}
              onIncrease={() => {
                const base =
                  state.filter.yearTo ?? state.filter.yearFrom ?? currentYear;
                onStateChange({
                  ...state,
                  filter: normalizeFilter({
                    ...state.filter,
                    yearTo: Math.min(currentYear + 1, base + 1),
                  }),
                });
              }}
            />

            <StepperControl
              label="Voto TMDB min"
              valueText={
                state.filter.minRating != null
                  ? state.filter.minRating.toFixed(1)
                  : "Qualsiasi"
              }
              onDecrease={() => {
                const next = Math.max(
                  0,
                  (state.filter.minRating ?? 0.5) - 0.5
                );
                onStateChange({
                  ...state,
                  filter: {
                    ...state.filter,
                    minRating: next > 0 ? next : null,
                  },
                });
              }}
              onIncrease={() => {
                const next = Math.min(
                  10,
                  (state.filter.minRating ?? -0.5) + 0.5
                );
                onStateChange({
                  ...state,
                  filter: {
                    ...state.filter,
                    minRating: next,
                  },
                });
              }}
            />
          </div>

          {showCategoryFilter && availableCategories.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <button
                type="button"
                onClick={() => setShowCatDropdown((v) => !v)}
                className={`glass-surface tv-focus-pill ${
                  showCatDropdown || state.filter.categories.length > 0
                    ? "glass-accent-border"
                    : ""
                }`}
                style={{
                  alignSelf: "flex-start",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "8px 12px",
                  borderRadius: 8,
                  border: "none",
                  background:
                    showCatDropdown || state.filter.categories.length > 0
                      ? "rgba(var(--accent-rgb), 0.22)"
                      : "var(--glass-fill)",
                  color: "var(--text-primary)",
                  fontFamily: "var(--font-body)",
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: "pointer",
                }}
              >
                <Filter
                  size={16}
                  color={
                    state.filter.categories.length > 0 || showCatDropdown
                      ? "var(--accent)"
                      : "var(--text-secondary)"
                  }
                />
                <span>
                  {state.filter.categories.length === 0
                    ? "Categorie"
                    : `Categorie (${state.filter.categories.length})`}
                </span>
                {showCatDropdown ? (
                  <ChevronUp size={16} color="var(--text-secondary)" />
                ) : (
                  <ChevronDown size={16} color="var(--text-secondary)" />
                )}
              </button>

              {showCatDropdown && (
                <div
                  className="glass-surface"
                  style={{
                    maxHeight: 240,
                    overflowY: "auto",
                    padding: 8,
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                    background: "var(--glass-fill-strong)",
                  }}
                >
                  {availableCategories.map((cat) => {
                    const checked = state.filter.categories.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          const exists = state.filter.categories.includes(cat);
                          const nextCats = exists
                            ? state.filter.categories.filter((c) => c !== cat)
                            : [...state.filter.categories, cat];
                          onStateChange({
                            ...state,
                            filter: {
                              ...state.filter,
                              categories: nextCats,
                            },
                          });
                        }}
                        className="tv-focus-pill"
                        style={{
                          width: "100%",
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          padding: "9px 12px",
                          borderRadius: 8,
                          border: "none",
                          background: checked
                            ? "rgba(var(--accent-rgb), 0.18)"
                            : "transparent",
                          color: "var(--text-primary)",
                          fontFamily: "var(--font-body)",
                          fontSize: 13,
                          fontWeight: checked ? 700 : 500,
                          textAlign: "left",
                          cursor: "pointer",
                        }}
                      >
                        {checked ? (
                          <CheckSquare size={18} color="var(--accent)" />
                        ) : (
                          <Square size={18} color="var(--text-tertiary)" />
                        )}
                        <span
                          style={{
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {cat}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Action Buttons */}
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              type="button"
              disabled={!isFilterActive}
              onClick={() =>
                onStateChange({
                  ...state,
                  filter: {
                    yearFrom: null,
                    yearTo: null,
                    minRating: null,
                    categories: [],
                  },
                })
              }
              className="glass-surface tv-focus-pill"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 12px",
                borderRadius: 8,
                border: "none",
                background: isFilterActive ? "var(--glass-fill)" : "transparent",
                color: isFilterActive
                  ? "var(--text-primary)"
                  : "var(--text-disabled)",
                fontFamily: "var(--font-body)",
                fontSize: 12,
                fontWeight: 500,
                cursor: isFilterActive ? "pointer" : "not-allowed",
                opacity: isFilterActive ? 1 : 0.45,
              }}
            >
              <RotateCcw size={14} />
              <span>Azzera filtri</span>
            </button>

            <button
              type="button"
              onClick={() => setShowFilters(false)}
              className="glass-surface tv-focus-pill"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 12px",
                borderRadius: 8,
                border: "none",
                background: "var(--glass-fill)",
                color: "var(--text-primary)",
                fontFamily: "var(--font-body)",
                fontSize: 12,
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              <X size={14} />
              <span>Chiudi</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

interface StepperControlProps {
  label: string;
  valueText: string;
  onDecrease: () => void;
  onIncrease: () => void;
}

const StepperControl: React.FC<StepperControlProps> = ({
  label,
  valueText,
  onDecrease,
  onIncrease,
}) => {
  const stepBtnStyle: React.CSSProperties = {
    width: 34,
    height: 34,
    borderRadius: "50%",
    border: "none",
    background: "var(--glass-fill)",
    color: "var(--text-primary)",
    fontFamily: "var(--font-display)",
    fontSize: 16,
    fontWeight: 700,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span
        style={{
          fontFamily: "var(--font-body)",
          fontSize: 11,
          fontWeight: 500,
          color: "var(--text-tertiary)",
        }}
      >
        {label}
      </span>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button
          type="button"
          onClick={onDecrease}
          className="glass-surface tv-focus-pill"
          style={stepBtnStyle}
          aria-label={`Diminuisci ${label}`}
        >
          -
        </button>
        <span
          style={{
            width: 84,
            fontFamily: "var(--font-body)",
            fontSize: 13,
            fontWeight: 600,
            color: "var(--text-primary)",
            textAlign: "center",
          }}
        >
          {valueText}
        </span>
        <button
          type="button"
          onClick={onIncrease}
          className="glass-surface tv-focus-pill"
          style={stepBtnStyle}
          aria-label={`Aumenta ${label}`}
        >
          +
        </button>
      </div>
    </div>
  );
};
