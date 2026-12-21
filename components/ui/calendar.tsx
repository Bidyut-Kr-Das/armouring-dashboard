"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@/components/table/ui";

// The app's calendar (user, 21-Dec-26): every date field opens it instead of the browser's own picker. Values are
// "YYYY-MM-DD" strings, as the tables and forms already use; "" is no date. Weeks start on Monday.

const WEEK = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const isDay = (v: string | undefined | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
/** Today in India. */
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const parts = (v: string) => v.split("-").map(Number) as [number, number, number];
/** "21 Dec 2026". */
export const showDay = (v: string) => (isDay(v) ? `${Number(v.slice(8))} ${MONTHS[Number(v.slice(5, 7)) - 1].slice(0, 3)} ${v.slice(0, 4)}` : "");
const shift = (v: string, days: number) => {
  const [y, m, d] = parts(v);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/** A month grid. `onPick("")` clears. Arrow keys move the day, PageUp / PageDown the month, Enter picks. */
export function Calendar({ value, onPick, min, max }: { value: string; onPick: (v: string) => void; min?: string; max?: string }) {
  const [focus, setFocus] = useState(isDay(value) ? value : today());
  const [y, m] = parts(focus);
  const grid = useRef<HTMLDivElement>(null);
  const first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday = 0
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const now = today();
  const off = (v: string) => (!!min && v < min) || (!!max && v > max);
  const month = (n: number) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    setFocus(iso(d.getUTCFullYear(), d.getUTCMonth(), Math.min(parts(focus)[2], last)));
  };
  // keep the keyboard on the focused day as it moves
  useEffect(() => {
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${focus}"]`)?.focus({ preventScroll: true });
  }, [focus]);
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (step) setFocus(shift(focus, step));
    else if (e.key === "PageUp" || e.key === "PageDown") month(e.key === "PageUp" ? -1 : 1);
    else if (e.key === "Home" || e.key === "End") setFocus(iso(y, m - 1, e.key === "Home" ? 1 : days));
    else return;
    e.preventDefault();
  };

  return (
    <div className="w-64 select-none p-2">
      <div className="mb-1 flex items-center justify-between">
        <button type="button" onClick={() => month(-1)} aria-label="Previous month" className="press inline-flex size-7 items-center justify-center rounded-sm text-ink-2 hover:bg-hover hover:text-ink">
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <span className="text-label font-semibold text-ink" aria-live="polite">
          {MONTHS[m - 1]} <span className="num">{y}</span>
        </span>
        <button type="button" onClick={() => month(1)} aria-label="Next month" className="press inline-flex size-7 items-center justify-center rounded-sm text-ink-2 hover:bg-hover hover:text-ink">
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>
      <div ref={grid} role="grid" aria-label={`${MONTHS[m - 1]} ${y}`} onKeyDown={keys} className="grid grid-cols-7 gap-0.5">
        {WEEK.map((w) => (
          <span key={w} role="columnheader" className="py-1 text-center text-caption font-medium text-ink-3">
            {w}
          </span>
        ))}
        {Array.from({ length: first }, (_, i) => (
          <span key={`b${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const v = iso(y, m - 1, i + 1);
          const picked = v === value;
          return (
            <button
              key={v}
              type="button"
              data-day={v}
              role="gridcell"
              aria-selected={picked}
              aria-label={showDay(v)}
              tabIndex={v === focus ? 0 : -1}
              disabled={off(v)}
              onClick={() => onPick(v)}
              className={cn(
                "num press h-8 rounded-sm text-label",
                picked ? "bg-accent font-semibold text-on-accent" : v === now ? "border border-accent text-accent-ink hover:bg-accent-soft" : "text-ink hover:bg-hover",
                "disabled:cursor-not-allowed disabled:text-ink-3 disabled:opacity-50",
              )}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-line pt-2">
        <button type="button" onClick={() => onPick(now)} disabled={off(now)} className="press rounded-sm px-2 py-1 text-xs font-medium text-accent-ink hover:bg-accent-soft disabled:opacity-50">
          Today
        </button>
        <button type="button" onClick={() => onPick("")} className="press rounded-sm px-2 py-1 text-xs font-medium text-ink-2 hover:bg-hover">
          Clear
        </button>
      </div>
    </div>
  );
}

/**
 * The calendar in the top layer, under `anchor` (never clipped by a scrolling table). Opens on mount; `onClose` when the
 * reader clicks away or presses Escape (the browser's Popover API).
 */
export function CalendarPopover({ anchor, value, onPick, onClose, min, max }: { anchor: HTMLElement | null; value: string; onPick: (v: string) => void; onClose: () => void; min?: string; max?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el || !anchor) return;
    const place = () => {
      const a = anchor.getBoundingClientRect(), edge = 8;
      const below = window.innerHeight - a.bottom - edge;
      const up = el.offsetHeight + 6 > below && a.top > below;
      el.style.left = `${Math.max(edge, Math.min(a.left, window.innerWidth - el.offsetWidth - edge))}px`;
      el.style.top = `${up ? Math.max(edge, a.top - 6 - el.offsetHeight) : a.bottom + 6}px`;
    };
    const toggled = (e: Event) => (e as ToggleEvent).newState === "closed" && close.current();
    el.addEventListener("toggle", toggled);
    el.showPopover();
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      el.removeEventListener("toggle", toggled);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      if (el.matches(":popover-open")) el.hidePopover();
    };
  }, [anchor]);
  return (
    <div ref={ref} popover="auto" className="fixed m-0 rounded-panel border border-line bg-surface p-0 shadow-lg">
      <Calendar value={value} onPick={onPick} min={min} max={max} />
    </div>
  );
}

/**
 * A date field: shows the day, opens the calendar on click. Controlled (`value` + `onChange`) or in a form (`name`, with
 * `defaultValue`): a hidden input carries "YYYY-MM-DD" for the form. `autoOpen`: open at once (an edit cell).
 */
export function DateInput({
  value,
  defaultValue = "",
  onChange,
  name,
  label,
  placeholder = "Pick a date",
  min,
  max,
  disabled,
  autoOpen,
  onClose,
  className,
}: {
  value?: string;
  defaultValue?: string;
  onChange?: (v: string) => void;
  name?: string;
  label: string;
  placeholder?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  autoOpen?: boolean;
  onClose?: () => void;
  className?: string;
}) {
  const [own, setOwn] = useState(defaultValue);
  const v = value ?? own;
  const [open, setOpen] = useState(!!autoOpen);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const closedAt = useRef(0); // a click on the field that closed the calendar must not open it again
  const id = useId();
  const pick = (next: string) => {
    setOpen(false);
    if (value === undefined) setOwn(next);
    onChange?.(next);
    anchor?.focus();
  };
  return (
    <span className={cn("relative inline-flex", className)}>
      {name && <input type="hidden" name={name} value={v} />}
      <button
        ref={setAnchor}
        type="button"
        id={id}
        aria-label={`${label}: ${v ? showDay(v) : "no date"}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => Date.now() - closedAt.current > 250 && setOpen((o) => !o)}
        className="press inline-flex h-8 w-full min-w-36 items-center gap-2 rounded-sm border border-line bg-surface px-2 text-left text-sm text-ink hover:border-line-2 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <CalendarDays className="size-4 shrink-0 text-ink-3" aria-hidden />
        <span className={cn("num flex-1 truncate", !v && "text-ink-3")}>{v ? showDay(v) : placeholder}</span>
        {v && !disabled && !name && onChange && (
          <span
            role="button"
            tabIndex={-1}
            aria-label={`Clear ${label}`}
            onClick={(e) => {
              e.stopPropagation();
              pick("");
            }}
            className="inline-flex size-5 items-center justify-center rounded-sm text-ink-3 hover:bg-hover hover:text-ink"
          >
            <X className="size-3.5" aria-hidden />
          </span>
        )}
      </button>
      {open && (
        <CalendarPopover
          anchor={anchor}
          value={v}
          min={min}
          max={max}
          onPick={pick}
          onClose={() => {
            closedAt.current = Date.now();
            setOpen(false);
            onClose?.();
          }}
        />
      )}
    </span>
  );
}
