import React, { useCallback, useEffect, useState } from "react";
import { tauriApi } from "./api/tauri";
import { UpdateReminderToast } from "./components/UpdateReminderToast";
import { useInputNavigation } from "./hooks/useInputNavigation";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(err: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: err instanceof Error ? err.message : String(err),
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            width: "100vw",
            height: "100vh",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 14,
            padding: 32,
            background: "var(--surface-0)",
            color: "var(--text-primary)",
            textAlign: "center",
            boxSizing: "border-box",
          }}
        >
          <div style={{ fontSize: 18, fontWeight: 700 }}>
            Si e verificato un errore imprevisto
          </div>
          <div
            style={{
              maxWidth: 520,
              fontSize: 13,
              color: "var(--text-secondary)",
              wordBreak: "break-word",
            }}
          >
            {this.state.message}
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: "10px 22px",
              borderRadius: 9999,
              border: "none",
              background: "var(--accent)",
              color: "#FFFFFF",
              fontSize: 13.5,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Ricarica
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
import type { NavProps, Route } from "./navigation/routes";
import { AllCategoriesScreen } from "./screens/catalog/AllCategoriesScreen";
import {
  CategoryScreen,
  FilmScreen,
  SeriesScreen,
} from "./screens/catalog/CatalogGridScreens";
import { DownloadsScreen } from "./screens/catalog/DownloadsScreen";
import { HistoryScreen } from "./screens/catalog/HistoryScreen";
import { DetailsScreen } from "./screens/details/DetailsScreen";
import { PersonScreen } from "./screens/details/PersonScreen";
import { MainScreen } from "./screens/home/MainScreen";
import { EPGScreen } from "./screens/live/EPGScreen";
import { LiveScreen } from "./screens/live/LiveScreen";
import { MultiscreenScreen } from "./screens/live/MultiscreenScreen";
import {
  LoadingScreen,
  ProfileSelectionScreen,
  SetupScreen,
  SplashScreen,
  TasteSetupScreen,
  TermsScreen,
  WelcomeScreen,
} from "./screens/onboarding";
import { PlayerScreen } from "./screens/player/PlayerScreen";
import { SearchScreen } from "./screens/search/SearchScreen";
import { SettingsScreen } from "./screens/settings/SettingsScreen";

export default function App() {
  const [stack, setStack] = useState<Route[]>([{ name: "splash" }]);
  const current = stack[stack.length - 1];

  useEffect(() => {
    tauriApi
      .getPrefs()
      .then((prefs) => {
        if (prefs?.accentColor) {
          document.documentElement.dataset.accent = prefs.accentColor;
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const syncVisibility = () => {
      document.body.classList.toggle("app-hidden", document.hidden);
    };
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () => {
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, []);

  const isVideoSurfaceRoute =
    current.name === "player" || current.name === "multiscreen";

  useEffect(() => {
    const bg = isVideoSurfaceRoute ? "transparent" : "var(--surface-0)";
    document.documentElement.style.background = bg;
    document.body.style.background = bg;
    const rootEl = document.getElementById("root");
    if (rootEl) {
      rootEl.style.background = bg;
    }
  }, [isVideoSurfaceRoute]);

  const navigate = useCallback((route: Route) => {
    setStack((prev) => {
      const top = prev[prev.length - 1];
      if (top && JSON.stringify(top) === JSON.stringify(route)) return prev;
      return [...prev, route];
    });
  }, []);

  const replace = useCallback((route: Route) => {
    setStack((prev) => {
      if (prev.length === 0) return [route];
      return [...prev.slice(0, -1), route];
    });
  }, []);

  const clearAndNavigate = useCallback((route: Route) => {
    setStack([route]);
  }, []);

  const goBack = useCallback(() => {
    setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  }, []);

  useInputNavigation({
    enabled: current.name !== "player" && current.name !== "splash",
    onBack: goBack,
    onSearch: () => {
      if (
        current.name !== "search" &&
        current.name !== "welcome" &&
        current.name !== "terms" &&
        current.name !== "setup" &&
        current.name !== "loading"
      ) {
        navigate({ name: "search" });
      }
    },
  });

  const nav: NavProps = { navigate, replace, clearAndNavigate, goBack };

  const renderRoute = (route: Route, isOverlay = false) => {
    switch (route.name) {
    case "splash":
      return <SplashScreen nav={nav} />;
    case "profileSelection":
      return <ProfileSelectionScreen nav={nav} />;
    case "welcome":
      return <WelcomeScreen nav={nav} />;
    case "terms":
      return <TermsScreen nav={nav} />;
    case "setup":
      return <SetupScreen nav={nav} />;
    case "tasteSetup":
      return <TasteSetupScreen nav={nav} />;
    case "loading":
      return <LoadingScreen nav={nav} />;
    case "main":
      return <MainScreen nav={nav} initialTab={route.initialTab} />;
    case "film":
      return <FilmScreen {...nav} />;
    case "series":
      return <SeriesScreen {...nav} />;
    case "allCategories":
      return <AllCategoriesScreen {...nav} contentType={route.contentType} />;
    case "category":
      return (
        <CategoryScreen
          {...nav}
          categoryType={route.categoryType}
          categoryName={route.categoryName}
          title={route.title}
        />
      );
    case "details":
      return (
        <DetailsScreen
          key={`${route.contentType}-${route.contentId}`}
          {...nav}
          contentType={route.contentType}
          contentId={route.contentId}
          tmdbId={route.tmdbId}
        />
      );
    case "person":
      return (
        <PersonScreen
          {...nav}
          personId={route.personId}
          personName={route.personName}
        />
      );
    case "live":
      return <LiveScreen {...nav} initialCategory={route.initialCategory} />;
    case "epg":
      return <EPGScreen {...nav} />;
    case "multiscreen":
      return <MultiscreenScreen {...nav} />;
    case "search":
      return <SearchScreen {...nav} isOverlay={isOverlay} />;
    case "history":
      return <HistoryScreen {...nav} />;
    case "downloads":
      return <DownloadsScreen {...nav} />;
    case "settings":
      return <SettingsScreen {...nav} initialSection={route.initialSection} />;
    case "player":
      return <PlayerScreen {...nav} route={route} />;
    }
  };

  const isSearchOverlay = current.name === "search" && stack.length > 1;
  const baseRoute = isSearchOverlay ? stack[stack.length - 2] : current;

  return (
    <AppErrorBoundary>
      <div
        style={{
          width: "100%",
          height: "100%",
          pointerEvents: isSearchOverlay ? "none" : "auto",
        }}
        aria-hidden={isSearchOverlay ? "true" : undefined}
      >
        {renderRoute(baseRoute, false)}
      </div>
      {isSearchOverlay && <SearchScreen {...nav} isOverlay />}
      <UpdateReminderToast
        visible={
          ![
            "splash",
            "welcome",
            "terms",
            "setup",
            "tasteSetup",
            "loading",
            "player",
          ].includes(current.name)
        }
        onCheckTrigger={current.name === "main"}
      />
    </AppErrorBoundary>
  );
}
