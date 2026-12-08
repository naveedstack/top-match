"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { Icon } from "@/components/icon";
import { cn } from "@/lib/cn";

type InfoTipProps = {
  // What the tip explains, read out as "About <label>".
  label: string;
  children: ReactNode;
  // Which edge of the icon the panel lines up with. Use "end" near the right edge of a pane.
  align?: "start" | "end";
  className?: string;
};

const GAP = 6;
const MARGIN = 8;

/**
 * An (i) icon that explains a step or setting. Opens on hover, keyboard focus or tap, and
 * closes on Escape, blur or a click elsewhere. The panel is fixed to the viewport so scrolling
 * panes never clip it, and flips above the icon when there is no room below.
 */
export function InfoTip({ label, children, align = "start", className }: InfoTipProps) {
  const [open, setOpen] = useState(false);
  const tipId = useId();
  const wrapper = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLSpanElement>(null);

  // Measure and place the panel before paint; it renders hidden until placed.
  useLayoutEffect(() => {
    const element = panel.current;
    const anchor = wrapper.current?.getBoundingClientRect();
    if (!open || !element || !anchor) {
      return;
    }
    const box = element.getBoundingClientRect();
    const below = anchor.bottom + GAP;
    const top =
      below + box.height > window.innerHeight - MARGIN && anchor.top - GAP - box.height > MARGIN
        ? anchor.top - GAP - box.height
        : below;
    const preferred = align === "start" ? anchor.left : anchor.right - box.width;
    const left = Math.min(Math.max(preferred, MARGIN), window.innerWidth - box.width - MARGIN);
    element.style.top = `${top}px`;
    element.style.left = `${left}px`;
    element.style.visibility = "visible";
  }, [open, align]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    function onPointer(event: PointerEvent) {
      if (!wrapper.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <span
      className={cn("relative inline-flex align-middle", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      ref={wrapper}
    >
      <button
        aria-describedby={open ? tipId : undefined}
        aria-expanded={open}
        aria-label={`About ${label}`}
        className="inline-flex size-5 items-center justify-center rounded-full text-on-surface-variant hover:text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
        onFocus={() => setOpen(true)}
        type="button"
      >
        <Icon className="text-[17px]" name="info" />
      </button>
      {open ? (
        <span
          className="invisible fixed top-0 left-0 z-50 block w-72 max-w-[calc(100vw-1rem)] rounded-lg border border-outline-variant bg-surface-container-lowest p-3 text-left text-body-sm font-normal normal-case tracking-normal text-on-surface shadow-lg"
          id={tipId}
          ref={panel}
          role="tooltip"
        >
          {children}
        </span>
      ) : null}
    </span>
  );
}

/** A heading line inside an InfoTip. */
export function TipTitle({ children }: { children: ReactNode }) {
  return <span className="mb-1 block text-label-md font-semibold text-on-surface">{children}</span>;
}

/** A short example line inside an InfoTip. */
export function TipExample({ children }: { children: ReactNode }) {
  return (
    <span className="mt-2 block rounded-md bg-surface-container-low px-2 py-1.5 text-label-sm text-on-surface-variant">
      {children}
    </span>
  );
}
