import { useEffect, useRef } from "react";

export type NavDirection = "up" | "down" | "left" | "right";

export interface UseInputNavigationOptions {
  enabled?: boolean;
  onBack?: () => void;
  onSearch?: () => void;
  onConfirm?: () => void;
  onActionX?: () => void;
  onActionY?: () => void;
  onDirection?: (direction: NavDirection) => boolean | void;
  enableSpatialFocusFallback?: boolean;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return false;
}

function isElementVisible(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const style = window.getComputedStyle(el);
  if (style.visibility === "hidden" || style.display === "none" || style.opacity === "0") {
    return false;
  }
  return true;
}

function moveSpatialFocus(direction: NavDirection): void {
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], [role="button"]:not([aria-disabled="true"]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter(isElementVisible);

  if (candidates.length === 0) return;

  const active = document.activeElement as HTMLElement | null;
  if (!active || active === document.body || !candidates.includes(active)) {
    const first = candidates[0];
    first.focus();
    first.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    return;
  }

  const origin = active.getBoundingClientRect();
  const ox = origin.left + origin.width / 2;
  const oy = origin.top + origin.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  let fallback: HTMLElement | null = null;
  let fallbackScore = Number.POSITIVE_INFINITY;

  for (const el of candidates) {
    if (el === active) continue;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dx = cx - ox;
    const dy = cy - oy;

    let inDirection = false;
    let primary = 0;
    let secondary = 0;

    switch (direction) {
      case "right":
        inDirection = dx > 4;
        primary = dx;
        secondary = Math.abs(dy);
        break;
      case "left":
        inDirection = dx < -4;
        primary = -dx;
        secondary = Math.abs(dy);
        break;
      case "down":
        inDirection = dy > 4;
        primary = dy;
        secondary = Math.abs(dx);
        break;
      case "up":
        inDirection = dy < -4;
        primary = -dy;
        secondary = Math.abs(dx);
        break;
    }

    if (!inDirection) continue;

    const euclid = Math.hypot(dx, dy);
    if (euclid < fallbackScore) {
      fallbackScore = euclid;
      fallback = el;
    }

    // Bias toward elements aligned on the orthogonal axis
    const score = primary + secondary * 2.2;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  const target = best ?? fallback;
  if (target) {
    target.focus();
    target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }
}

function keyToDirection(key: string): NavDirection | null {
  switch (key) {
    case "ArrowUp":
      return "up";
    case "ArrowDown":
      return "down";
    case "ArrowLeft":
      return "left";
    case "ArrowRight":
      return "right";
    default:
      return null;
  }
}

/**
 * Global keyboard navigation (Arrow keys spatial focus, Enter/Space confirm,
 * Esc/Backspace -> back, Ctrl+F or / -> search) and Gamepad API polling.
 */
export function useInputNavigation(options: UseInputNavigationOptions): void {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  // Remove keyboard-nav ring when the user switches back to mouse
  useEffect(() => {
    const clearKeyboardNav = () => {
      document.body.classList.remove("keyboard-nav");
    };
    window.addEventListener("mousemove", clearKeyboardNav, { passive: true });
    window.addEventListener("mousedown", clearKeyboardNav, { passive: true });
    return () => {
      window.removeEventListener("mousemove", clearKeyboardNav);
      window.removeEventListener("mousedown", clearKeyboardNav);
    };
  }, []);

  // Keyboard shortcuts & arrow navigation
  useEffect(() => {
    if (options.enabled === false) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const opts = optionsRef.current;
      const editable = isEditableElement(e.target);

      // Ctrl+F / Cmd+F always triggers search
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        if (opts.onSearch) {
          e.preventDefault();
          opts.onSearch();
        }
        return;
      }

      // "/" triggers search when not typing in a field
      if (!editable && e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (opts.onSearch) {
          e.preventDefault();
          opts.onSearch();
        }
        return;
      }

      // Arrow keys spatial navigation
      const dir = keyToDirection(e.key);
      if (dir && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const target = e.target instanceof HTMLElement ? e.target : null;
        if (target) {
          if (target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable) {
            return;
          }
          if (target.tagName === "INPUT" && (dir === "left" || dir === "right")) {
            return;
          }
        }

        e.preventDefault();
        document.body.classList.add("keyboard-nav");
        const handled = opts.onDirection?.(dir);
        if (!handled && opts.enableSpatialFocusFallback !== false) {
          moveSpatialFocus(dir);
        }
        return;
      }

      // Enter / Space on custom focusable containers
      if (!editable && (e.key === "Enter" || e.key === " ")) {
        const active = document.activeElement;
        if (
          active instanceof HTMLElement &&
          active !== document.body &&
          active.tagName !== "BUTTON" &&
          active.tagName !== "A"
        ) {
          e.preventDefault();
          if (opts.onConfirm) {
            opts.onConfirm();
          } else {
            active.click();
          }
          return;
        }
      }

      // Escape triggers back (and blurs input if inside one)
      if (e.key === "Escape") {
        if (editable && e.target instanceof HTMLElement) {
          e.target.blur();
          return;
        }
        if (opts.onBack) {
          e.preventDefault();
          opts.onBack();
        }
        return;
      }

      // Backspace triggers back only when not typing in an input
      if (e.key === "Backspace" && !editable) {
        if (opts.onBack) {
          e.preventDefault();
          opts.onBack();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [options.enabled]);

  // Gamepad API polling
  useEffect(() => {
    if (options.enabled === false) return;
    if (typeof navigator === "undefined" || !navigator.getGamepads) return;

    let rafId = 0;
    const prevButtons = new Map<number, boolean[]>();
    const lastDirRepeat = new Map<NavDirection, number>();
    const DIR_REPEAT_MS = 180;
    const STICK_THRESHOLD = 0.55;

    const triggerDirection = (dir: NavDirection, now: number) => {
      const last = lastDirRepeat.get(dir) ?? 0;
      if (now - last < DIR_REPEAT_MS) return;
      lastDirRepeat.set(dir, now);

      document.body.classList.add("keyboard-nav");
      const opts = optionsRef.current;
      const handled = opts.onDirection?.(dir);
      if (!handled && opts.enableSpatialFocusFallback !== false) {
        moveSpatialFocus(dir);
      }
    };

    const poll = (now: number) => {
      const pads = navigator.getGamepads();
      const opts = optionsRef.current;

      for (let padIdx = 0; padIdx < pads.length; padIdx++) {
        const pad = pads[padIdx];
        if (!pad || !pad.connected) continue;

        const prev = prevButtons.get(padIdx) ?? [];
        const curr = pad.buttons.map((b) => b.pressed);

        const justPressed = (btnIndex: number) =>
          Boolean(curr[btnIndex] && !prev[btnIndex]);

        // A (0): Confirm / Click active element
        if (justPressed(0)) {
          if (opts.onConfirm) {
            opts.onConfirm();
          } else if (document.activeElement instanceof HTMLElement) {
            document.activeElement.click();
          }
        }

        // B (1): Back
        if (justPressed(1)) {
          opts.onBack?.();
        }

        // X (2): Action X or Search
        if (justPressed(2)) {
          if (opts.onActionX) {
            opts.onActionX();
          } else {
            opts.onSearch?.();
          }
        }

        // Y (3): Action Y
        if (justPressed(3)) {
          opts.onActionY?.();
        }

        // D-Pad (12=Up, 13=Down, 14=Left, 15=Right) + Left Stick
        const axisX = pad.axes[0] ?? 0;
        const axisY = pad.axes[1] ?? 0;

        if (curr[12] || axisY < -STICK_THRESHOLD) {
          triggerDirection("up", now);
        } else if (curr[13] || axisY > STICK_THRESHOLD) {
          triggerDirection("down", now);
        } else {
          lastDirRepeat.delete("up");
          lastDirRepeat.delete("down");
        }

        if (curr[14] || axisX < -STICK_THRESHOLD) {
          triggerDirection("left", now);
        } else if (curr[15] || axisX > STICK_THRESHOLD) {
          triggerDirection("right", now);
        } else {
          lastDirRepeat.delete("left");
          lastDirRepeat.delete("right");
        }

        prevButtons.set(padIdx, curr);
      }

      rafId = requestAnimationFrame(poll);
    };

    rafId = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(rafId);
  }, [options.enabled]);
}
