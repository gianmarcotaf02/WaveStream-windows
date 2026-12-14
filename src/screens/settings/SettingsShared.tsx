import React from "react";
import { GlassSurface } from "../../components";

export const SectionCard: React.FC<{
  title?: string;
  description?: string;
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ title, description, children, style }) => (
  <GlassSurface
    fill="rgba(255, 255, 255, 0.05)"
    style={{
      padding: "20px 22px",
      display: "flex",
      flexDirection: "column",
      gap: 16,
      ...style,
    }}
  >
    {(title || description) && (
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {title && (
          <h3
            style={{
              margin: 0,
              fontFamily: "var(--font-display)",
              fontSize: 15,
              fontWeight: 600,
              color: "var(--text-primary)",
            }}
          >
            {title}
          </h3>
        )}
        {description && (
          <p
            style={{
              margin: 0,
              fontSize: 13,
              color: "var(--text-tertiary)",
              lineHeight: 1.45,
            }}
          >
            {description}
          </p>
        )}
      </div>
    )}
    {children}
  </GlassSurface>
);

export const SettingRow: React.FC<{
  label: string;
  description?: string;
  control: React.ReactNode;
}> = ({ label, description, control }) => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 20,
      padding: "6px 0",
    }}
  >
    <div style={{ flex: 1, minWidth: 0 }}>
      <div
        style={{
          fontSize: 14,
          fontWeight: 600,
          color: "var(--text-primary)",
        }}
      >
        {label}
      </div>
      {description && (
        <div
          style={{
            fontSize: 12,
            color: "var(--text-tertiary)",
            marginTop: 2,
            lineHeight: 1.4,
          }}
        >
          {description}
        </div>
      )}
    </div>
    <div style={{ flexShrink: 0 }}>{control}</div>
  </div>
);

export const GlassToggle: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
}> = ({ checked, onChange, disabled = false, ariaLabel }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className="tv-focus-pill"
    style={{
      width: 48,
      height: 28,
      borderRadius: 9999,
      border: "1px solid rgba(255, 255, 255, 0.16)",
      background: checked ? "var(--accent)" : "rgba(255, 255, 255, 0.10)",
      padding: 3,
      display: "inline-flex",
      alignItems: "center",
      justifyContent: checked ? "flex-end" : "flex-start",
      cursor: disabled ? "not-allowed" : "pointer",
      opacity: disabled ? 0.5 : 1,
      transition: "background-color 180ms ease",
    }}
  >
    <span
      style={{
        width: 20,
        height: 20,
        borderRadius: "50%",
        background: "#FFFFFF",
        boxShadow: "0 2px 6px rgba(0,0,0,0.35)",
      }}
    />
  </button>
);

export const GlassInput: React.FC<
  React.InputHTMLAttributes<HTMLInputElement> & { label?: string }
> = ({ label, style, ...rest }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 6, width: "100%" }}>
    {label && (
      <label
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: "var(--text-secondary)",
        }}
      >
        {label}
      </label>
    )}
    <input
      className="tv-focus-pill"
      style={{
        width: "100%",
        height: 40,
        padding: "0 14px",
        borderRadius: 10,
        border: "1px solid var(--surface-border-strong)",
        background: "rgba(4, 9, 16, 0.65)",
        color: "var(--text-primary)",
        fontFamily: "var(--font-body)",
        fontSize: 13.5,
        outline: "none",
        ...style,
      }}
      {...rest}
    />
  </div>
);

export const GlassButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: "primary" | "secondary" | "danger";
  }
> = ({ variant = "secondary", children, style, disabled, ...rest }) => {
  const bg =
    variant === "primary"
      ? "linear-gradient(135deg, var(--accent), var(--accent-dark))"
      : variant === "danger"
      ? "rgba(255, 107, 94, 0.16)"
      : "rgba(255, 255, 255, 0.08)";

  const border =
    variant === "primary"
      ? "1px solid rgba(255, 255, 255, 0.2)"
      : variant === "danger"
      ? "1px solid rgba(255, 107, 94, 0.35)"
      : "1px solid var(--surface-border)";

  const color =
    variant === "danger"
      ? "var(--error)"
      : variant === "primary"
      ? "#FFFFFF"
      : "var(--text-primary)";

  return (
    <button
      type="button"
      disabled={disabled}
      className="tv-focus-pill"
      style={{
        height: 38,
        padding: "0 16px",
        borderRadius: 10,
        border,
        background: bg,
        color,
        fontFamily: "var(--font-body)",
        fontSize: 13,
        fontWeight: 600,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
        ...style,
      }}
      {...rest}
    >
      {children}
    </button>
  );
};

export const OptionChipGroup: React.FC<{
  options: Array<{ value: string | number; label: string }>;
  value: string | number;
  onChange: (val: string | number) => void;
}> = ({ options, value, onChange }) => (
  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
    {options.map((opt) => {
      const selected = opt.value === value;
      return (
        <button
          key={String(opt.value)}
          type="button"
          onClick={() => onChange(opt.value)}
          className="tv-focus-pill"
          style={{
            height: 34,
            padding: "0 14px",
            borderRadius: 9999,
            border: selected
              ? "1px solid var(--accent)"
              : "1px solid var(--surface-border)",
            background: selected
              ? "rgba(var(--accent-rgb), 0.22)"
              : "rgba(255, 255, 255, 0.05)",
            color: selected ? "var(--text-primary)" : "var(--text-secondary)",
            fontFamily: "var(--font-body)",
            fontSize: 12.5,
            fontWeight: selected ? 600 : 500,
            cursor: "pointer",
          }}
        >
          {opt.label}
        </button>
      );
    })}
  </div>
);

export const StatusBanner: React.FC<{
  type: "success" | "error" | "info";
  message: string;
}> = ({ type, message }) => {
  const color =
    type === "success"
      ? "var(--success)"
      : type === "error"
      ? "var(--error)"
      : "var(--info)";
  const bg =
    type === "success"
      ? "rgba(76, 224, 168, 0.12)"
      : type === "error"
      ? "rgba(255, 107, 94, 0.12)"
      : "rgba(88, 166, 255, 0.12)";
  const border =
    type === "success"
      ? "rgba(76, 224, 168, 0.30)"
      : type === "error"
      ? "rgba(255, 107, 94, 0.30)"
      : "rgba(88, 166, 255, 0.30)";

  return (
    <div
      style={{
        padding: "10px 14px",
        borderRadius: 10,
        background: bg,
        border: `1px solid ${border}`,
        color,
        fontSize: 13,
        fontWeight: 500,
        lineHeight: 1.4,
      }}
    >
      {message}
    </div>
  );
};
