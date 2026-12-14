import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Film, Heart, LayoutGrid, Search, Tv, X } from "lucide-react";
import { Category, tauriApi } from "../../api/tauri";
import {
  AuroraBackground,
  CarouselItemData,
  CategoryCard,
  GlassSurface,
  WindowTitleBar,
} from "../../components";
import { NavProps } from "../../navigation/routes";

export interface AllCategoriesScreenProps extends NavProps {
  contentType: "movies" | "series";
}

interface CategoryEntry {
  name: string;
  itemCount: number;
  isViewAll?: boolean;
}

export const AllCategoriesScreen: React.FC<AllCategoriesScreenProps> = ({
  contentType,
  navigate,
  goBack,
}) => {
  const isMovies = contentType === "movies";
  const [categories, setCategories] = useState<CategoryEntry[]>([]);
  const [favoriteNames, setFavoriteNames] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const catType = isMovies ? "MOVIE" : "SERIES";
      const [cats, favs] = await Promise.all([
        tauriApi.getCategories(catType),
        tauriApi.getFavorites().catch(() => []),
      ]);

      const visibleCats = (cats as Category[]).filter((c) => !c.isHidden);
      const totalCount = visibleCats.reduce((acc, c) => acc + (c.itemCount || 0), 0);

      const viewAllEntry: CategoryEntry = {
        name: isMovies ? "Tutti i film" : "Tutte le serie",
        itemCount: totalCount,
        isViewAll: true,
      };

      const mapped: CategoryEntry[] = visibleCats.map((c) => ({
        name: c.name,
        itemCount: c.itemCount,
      }));

      setCategories([viewAllEntry, ...mapped]);

      const favSet = new Set<string>();
      for (const f of favs) {
        if (f.category) {
          favSet.add(f.category);
        }
        if (
          (isMovies && f.contentType === "MOVIE") ||
          (!isMovies && f.contentType === "SERIES")
        ) {
          if (f.contentId === 0 && f.title) {
            favSet.add(f.title);
          }
        }
      }
      setFavoriteNames(favSet);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore nel caricamento delle categorie");
    } finally {
      setLoading(false);
    }
  }, [isMovies]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (searchQuery) {
          setSearchQuery("");
        } else {
          goBack();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goBack, searchQuery]);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, searchQuery]);

  const handleToggleFavorite = async (cat: CategoryEntry) => {
    if (cat.isViewAll) return;
    const catTypeKey = isMovies ? "movies" : "series";
    setFavoriteNames((prev) => {
      const next = new Set(prev);
      if (next.has(cat.name)) {
        next.delete(cat.name);
      } else {
        next.add(cat.name);
      }
      return next;
    });
    try {
      const isFav = await tauriApi.toggleCategoryFavorite(catTypeKey, cat.name);
      setFavoriteNames((prev) => {
        const next = new Set(prev);
        if (isFav) next.add(cat.name);
        else next.delete(cat.name);
        return next;
      });
    } catch {
      // Revert on failure
      setFavoriteNames((prev) => {
        const next = new Set(prev);
        if (next.has(cat.name)) next.delete(cat.name);
        else next.add(cat.name);
        return next;
      });
    }
  };

  const handleCardClick = (cat: CategoryEntry) => {
    if (cat.isViewAll) {
      navigate({ name: isMovies ? "film" : "series" });
      return;
    }
    navigate({
      name: "category",
      categoryType: isMovies ? "movie" : "series",
      categoryName: cat.name,
      title: cat.name,
    });
  };

  const realCategoryCount = Math.max(0, categories.length - 1);

  return (
    <div
      style={{
        position: "relative",
        width: "100vw",
        height: "100vh",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <AuroraBackground />
      <WindowTitleBar title={isMovies ? "Categorie Film" : "Categorie Serie"} />

      <div
        style={{
          position: "relative",
          zIndex: 1,
          flex: 1,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          padding: "24px 40px 28px",
          gap: 20,
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <button
              type="button"
              onClick={goBack}
              aria-label="Indietro"
              className="glass-surface tv-focus-pill"
              style={{
                width: 42,
                height: 42,
                borderRadius: "50%",
                border: "none",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--text-primary)",
                cursor: "pointer",
              }}
            >
              <ArrowLeft size={20} />
            </button>

            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                background: "rgba(var(--accent-rgb), 0.16)",
                border: "1px solid rgba(var(--accent-rgb), 0.35)",
                color: "var(--accent)",
              }}
            >
              <LayoutGrid size={20} />
            </div>

            <div>
              <h1
                style={{
                  margin: 0,
                  fontFamily: "var(--font-display)",
                  fontSize: 24,
                  fontWeight: 700,
                  color: "var(--text-primary)",
                  lineHeight: "30px",
                }}
              >
                {isMovies ? "Categorie Film" : "Categorie Serie"}
              </h1>
              <div
                style={{
                  fontSize: 12,
                  color: "var(--text-tertiary)",
                  marginTop: 2,
                }}
              >
                Click destro o icona cuore per aggiungere ai preferiti
              </div>
            </div>
          </div>

          <GlassSurface
            style={{
              padding: "8px 14px",
              borderRadius: 9999,
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            {isMovies ? (
              <Film size={15} color="var(--accent)" />
            ) : (
              <Tv size={15} color="var(--accent)" />
            )}
            <span
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: "var(--text-secondary)",
              }}
            >
              {realCategoryCount} categorie
            </span>
          </GlassSurface>
        </div>

        {/* Search bar */}
        <div style={{ flexShrink: 0, maxWidth: 460, width: "100%" }}>
          <GlassSurface
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 14px",
              borderRadius: 12,
              background: "var(--glass-fill-dark)",
            }}
          >
            <Search size={18} color="var(--text-tertiary)" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cerca categoria..."
              aria-label="Cerca categoria"
              style={{
                flex: 1,
                background: "transparent",
                border: "none",
                outline: "none",
                color: "var(--text-primary)",
                fontFamily: "var(--font-body)",
                fontSize: 14,
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Cancella ricerca"
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--text-tertiary)",
                  cursor: "pointer",
                  display: "inline-flex",
                  padding: 2,
                }}
              >
                <X size={16} />
              </button>
            )}
          </GlassSurface>
        </div>

        {/* Grid */}
        <div style={{ flex: 1, overflowY: "auto", paddingRight: 6 }}>
          {loading ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                gap: 16,
              }}
            >
              {Array.from({ length: 12 }).map((_, i) => (
                <div
                  key={i}
                  className="skeleton-shimmer"
                  style={{ height: 112, borderRadius: 12 }}
                />
              ))}
            </div>
          ) : error ? (
            <GlassSurface style={{ padding: 24, borderRadius: 14 }}>
              <div style={{ color: "var(--error)", fontWeight: 600, marginBottom: 8 }}>
                {error}
              </div>
              <button
                type="button"
                onClick={loadData}
                className="glass-surface tv-focus-pill"
                style={{
                  padding: "8px 16px",
                  borderRadius: 8,
                  border: "none",
                  color: "var(--text-primary)",
                  cursor: "pointer",
                }}
              >
                Riprova
              </button>
            </GlassSurface>
          ) : filteredCategories.length === 0 ? (
            <div
              style={{
                padding: "48px 0",
                textAlign: "center",
                color: "var(--text-tertiary)",
                fontSize: 15,
              }}
            >
              Nessuna categoria trovata per "{searchQuery}".
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                gap: 16,
                paddingBottom: 24,
              }}
            >
              {filteredCategories.map((cat) => {
                const isFav = !cat.isViewAll && favoriteNames.has(cat.name);
                const item: CarouselItemData = {
                  id: cat.isViewAll ? "__all__" : cat.name,
                  title: cat.name,
                  contentType: isMovies ? "CATEGORY_MOVIE" : "CATEGORY_SERIES",
                  contentCount: cat.itemCount,
                  isFavorite: isFav,
                };

                return (
                  <div
                    key={String(item.id)}
                    style={{ position: "relative", width: "100%" }}
                  >
                    <CategoryCard
                      item={item}
                      isFavorite={isFav}
                      onClick={() => handleCardClick(cat)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        handleToggleFavorite(cat);
                      }}
                      style={{
                        width: "100%",
                        height: 114,
                        ...(cat.isViewAll
                          ? {
                              border: "1px solid rgba(var(--accent-rgb), 0.45)",
                              background:
                                "linear-gradient(135deg, rgba(var(--accent-rgb), 0.28) 0%, var(--surface-2) 100%)",
                            }
                          : {}),
                      }}
                    />

                    {!cat.isViewAll && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleFavorite(cat);
                        }}
                        aria-label={
                          isFav
                            ? `Rimuovi ${cat.name} dai preferiti`
                            : `Aggiungi ${cat.name} ai preferiti`
                        }
                        title={isFav ? "Rimuovi dai preferiti" : "Aggiungi ai preferiti"}
                        style={{
                          position: "absolute",
                          top: 10,
                          right: 10,
                          width: 28,
                          height: 28,
                          borderRadius: "50%",
                          border: "none",
                          background: "rgba(4, 7, 12, 0.45)",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                          color: isFav ? "#E8112D" : "var(--text-tertiary)",
                        }}
                      >
                        <Heart
                          size={14}
                          fill={isFav ? "#E8112D" : "none"}
                          color={isFav ? "#E8112D" : "currentColor"}
                        />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
