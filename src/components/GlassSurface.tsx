import React, { useEffect } from "react";
import { Check } from "lucide-react";

export interface GlassSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
  accentBorder?: boolean;
  fill?: string;
}

export const GlassSurface: React.FC<GlassSurfaceProps> = ({
  children,
  accentBorder = false,
  fill,
  className = "",
  style,
  ...rest
}) => {
  return (
    <div
      className={`glass-surface ${accentBorder ? "glass-accent-border" : ""} ${className}`.trim()}
      style={{
        ...(fill ? { background: fill } : {}),
        ...style,
      }}
      {...rest}
    >
      {children}
    </div>
  );
};

export interface GlassCardProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children?: React.ReactNode;
  accentBorder?: boolean;
  fill?: string;
}

export const GlassCard: React.FC<GlassCardProps> = ({
  children,
  accentBorder = false,
  fill,
  className = "",
  style,
  disabled,
  type = "button",
  ...rest
}) => {
  return (
    <button
      type={type}
      disabled={disabled}
      className={`glass-card tv-focus-pill ${accentBorder ? "glass-accent-border" : ""} ${className}`.trim()}
      style={{
        border: "none",
        color: "inherit",
        textAlign: "left",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.45 : 1,
        ...(fill ? { background: fill } : {}),
        ...style,
      }}
      {...rest}
    >
      {children}
    </button>
  );
};

export interface GlassDialogProps {
  open: boolean;
  onDismissRequest: () => void;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  maxWidth?: string | number;
}

export const GlassDialog: React.FC<GlassDialogProps> = ({
  open,
  onDismissRequest,
  children,
  className = "",
  style,
  maxWidth = 560,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onDismissRequest();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onDismissRequest]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onDismissRequest();
        }
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        backgroundColor: "rgba(2, 5, 10, 0.72)",
        backdropFilter: "blur(6px)",
      }}
    >
      <div
        className={`glass-dialog ${className}`.trim()}
        style={{
          width: "100%",
          maxWidth,
          maxHeight: "90vh",
          overflowY: "auto",
          padding: 24,
          ...style,
        }}
      >
        {children}
      </div>
    </div>
  );
};

export interface GlassDropdownMenuProps {
  expanded: boolean;
  onDismissRequest?: () => void;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export const GlassDropdownMenu: React.FC<GlassDropdownMenuProps> = ({
  expanded,
  onDismissRequest,
  children,
  className = "",
  style,
}) => {
  useEffect(() => {
    if (!expanded || !onDismissRequest) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onDismissRequest();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [expanded, onDismissRequest]);

  if (!expanded) return null;

  return (
    <div
      role="menu"
      className={`glass-dropdown ${className}`.trim()}
      style={{
        padding: 6,
        display: "flex",
        flexDirection: "column",
        gap: 4,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

export interface GlassDropdownMenuItemProps {
  text: string;
  isSelected?: boolean;
  onClick: () => void;
  className?: string;
}

export const GlassDropdownMenuItem: React.FC<GlassDropdownMenuItemProps> = ({
  text,
  isSelected = false,
  onClick,
  className = "",
}) => {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`tv-focus-pill ${className}`.trim()}
      style={{
        width: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        padding: "10px 14px",
        borderRadius: 10,
        border: "none",
        background: isSelected
          ? "rgba(var(--accent-rgb), 0.18)"
          : "transparent",
        color: isSelected ? "var(--text-primary)" : "var(--text-secondary)",
        fontFamily: "var(--font-body)",
        fontSize: 14,
        fontWeight: isSelected ? 600 : 400,
        cursor: "pointer",
        textAlign: "left",
      }}
    >
      <span>{text}</span>
      {isSelected && (
        <Check
          size={16}
          style={{ color: "var(--accent)", flexShrink: 0 }}
        />
      )}
    </button>
  );
};
