import React, { useEffect, useState } from "react";
import { Check, FileText, ShieldCheck } from "lucide-react";
import { tauriApi } from "../../api/tauri";
import {
  GlassSurface,
  OnboardingBackground,
  WindowTitleBar,
} from "../../components";
import { NavProps } from "../../navigation/routes";

export interface TermsScreenProps {
  nav: NavProps;
}

type DocTab = "terms" | "privacy";

export const TermsScreen: React.FC<TermsScreenProps> = ({ nav }) => {
  const [activeDoc, setActiveDoc] = useState<DocTab>("terms");
  const [termsHtml, setTermsHtml] = useState<string>("");
  const [privacyHtml, setPrivacyHtml] = useState<string>("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/assets/terms.html").then((r) => (r.ok ? r.text() : "")),
      fetch("/assets/privacy.html").then((r) => (r.ok ? r.text() : "")),
    ])
      .then(([t, p]) => {
        if (cancelled) return;
        setTermsHtml(t);
        setPrivacyHtml(p);
      })
      .catch(() => {
        // Fallback handled in UI
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const canProceed = acceptTerms && acceptPrivacy && !submitting;

  const handleContinue = async () => {
    if (!canProceed) return;
    setSubmitting(true);
    try {
      const prefs = await tauriApi.getPrefs();
      await tauriApi.updatePrefs({ ...prefs, termsAccepted: true });
      nav.replace({ name: "setup" });
    } catch {
      nav.replace({ name: "setup" });
    }
  };

  const currentHtml = activeDoc === "terms" ? termsHtml : privacyHtml;

  return (
    <div
      style={{
        position: "relative",
        width: "100vw",
        height: "100vh",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <OnboardingBackground>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: "100%",
            height: "100%",
          }}
        >
          <WindowTitleBar
            style={{
              background: "transparent",
              borderBottom: "none",
              backdropFilter: "none",
            }}
          />

          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "16px 40px 32px",
              overflow: "hidden",
            }}
          >
            <GlassSurface
              accentBorder
              style={{
                width: "100%",
                maxWidth: 820,
                height: "100%",
                maxHeight: 680,
                padding: "28px 32px",
                borderRadius: 24,
                background: "rgba(8, 17, 26, 0.84)",
                display: "flex",
                flexDirection: "column",
                gap: 18,
              }}
            >
              {/* Header */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <div>
                  <h1
                    style={{
                      margin: 0,
                      fontFamily: "var(--font-display)",
                      fontSize: 24,
                      fontWeight: 700,
                      color: "var(--text-primary)",
                    }}
                  >
                    Termini di Servizio e Privacy
                  </h1>
                  <p
                    style={{
                      margin: "4px 0 0",
                      fontFamily: "var(--font-body)",
                      fontSize: 13,
                      color: "var(--text-secondary)",
                    }}
                  >
                    Leggi e accetta entrambi i documenti per continuare
                  </p>
                </div>

                {/* Document Switcher */}
                <div
                  style={{
                    display: "inline-flex",
                    padding: 4,
                    borderRadius: 9999,
                    background: "rgba(255, 255, 255, 0.06)",
                    border: "1px solid var(--surface-border)",
                    gap: 4,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setActiveDoc("terms")}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "7px 14px",
                      borderRadius: 9999,
                      border: "none",
                      background:
                        activeDoc === "terms" ? "var(--accent)" : "transparent",
                      color:
                        activeDoc === "terms"
                          ? "#FFFFFF"
                          : "var(--text-secondary)",
                      fontFamily: "var(--font-body)",
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <FileText size={14} />
                    <span>Termini di Servizio</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveDoc("privacy")}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "7px 14px",
                      borderRadius: 9999,
                      border: "none",
                      background:
                        activeDoc === "privacy"
                          ? "var(--accent)"
                          : "transparent",
                      color:
                        activeDoc === "privacy"
                          ? "#FFFFFF"
                          : "var(--text-secondary)",
                      fontFamily: "var(--font-body)",
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <ShieldCheck size={14} />
                    <span>Privacy Policy</span>
                  </button>
                </div>
              </div>

              {/* HTML Viewer */}
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  borderRadius: 14,
                  border: "1px solid var(--surface-border)",
                  background: "rgba(4, 7, 12, 0.7)",
                  overflow: "hidden",
                }}
              >
                {currentHtml ? (
                  <iframe
                    title={
                      activeDoc === "terms"
                        ? "Termini di Servizio"
                        : "Privacy Policy"
                    }
                    srcDoc={currentHtml}
                    sandbox=""
                    style={{
                      width: "100%",
                      height: "100%",
                      border: "none",
                      background: "transparent",
                    }}
                  />
                ) : (
                  <div
                    style={{
                      padding: 24,
                      color: "var(--text-secondary)",
                      fontFamily: "var(--font-body)",
                      fontSize: 14,
                    }}
                  >
                    Caricamento documento...
                  </div>
                )}
              </div>

              {/* Mandatory Checkboxes */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <CheckboxRow
                  checked={acceptTerms}
                  onToggle={() => setAcceptTerms((v) => !v)}
                  label="Ho letto e accetto i Termini di Servizio di WaveStream"
                />
                <CheckboxRow
                  checked={acceptPrivacy}
                  onToggle={() => setAcceptPrivacy((v) => !v)}
                  label="Ho letto e accetto l'Informativa sulla Privacy"
                />
              </div>

              {/* Continue Button */}
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  disabled={!canProceed}
                  onClick={handleContinue}
                  style={{
                    padding: "11px 28px",
                    borderRadius: 9999,
                    border: "none",
                    background: canProceed
                      ? "var(--accent)"
                      : "rgba(255, 255, 255, 0.12)",
                    color: canProceed ? "#FFFFFF" : "var(--text-hint)",
                    fontFamily: "var(--font-body)",
                    fontSize: 14,
                    fontWeight: 700,
                    cursor: canProceed ? "pointer" : "not-allowed",
                  }}
                >
                  {submitting ? "Salvataggio..." : "Accetta e continua"}
                </button>
              </div>
            </GlassSurface>
          </div>
        </div>
      </OnboardingBackground>
    </div>
  );
};

interface CheckboxRowProps {
  checked: boolean;
  onToggle: () => void;
  label: string;
}

const CheckboxRow: React.FC<CheckboxRowProps> = ({
  checked,
  onToggle,
  label,
}) => (
  <button
    type="button"
    onClick={onToggle}
    style={{
      display: "flex",
      alignItems: "center",
      gap: 12,
      padding: "10px 14px",
      borderRadius: 12,
      border: checked
        ? "1px solid rgba(var(--accent-rgb), 0.55)"
        : "1px solid var(--surface-border)",
      background: checked
        ? "rgba(var(--accent-rgb), 0.12)"
        : "rgba(255, 255, 255, 0.04)",
      color: "var(--text-primary)",
      fontFamily: "var(--font-body)",
      fontSize: 13,
      fontWeight: 500,
      cursor: "pointer",
      textAlign: "left",
    }}
  >
    <span
      style={{
        width: 20,
        height: 20,
        borderRadius: 6,
        border: checked
          ? "1px solid var(--accent)"
          : "1px solid var(--surface-border-strong)",
        background: checked ? "var(--accent)" : "transparent",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        color: "#FFFFFF",
        flexShrink: 0,
      }}
    >
      {checked && <Check size={14} strokeWidth={3} />}
    </span>
    <span>{label}</span>
  </button>
);

export default TermsScreen;
