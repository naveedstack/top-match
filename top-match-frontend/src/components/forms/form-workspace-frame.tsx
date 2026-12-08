import { type ReactNode, type Ref } from "react";

import { cn } from "@/lib/cn";

export type WorkspaceView = "builder" | "preview";

export function FormWorkspaceFrame({
  subheader,
  builder,
  preview,
  footer,
  mobileView,
  builderRef,
}: {
  subheader: ReactNode;
  builder: ReactNode;
  preview: ReactNode;
  // Pinned under both panes, always visible.
  footer?: ReactNode;
  // Below the lg breakpoint, show one pane at a time instead of splitting the screen.
  mobileView?: WorkspaceView;
  builderRef?: Ref<HTMLDivElement>;
}) {
  const single = mobileView !== undefined;
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <div className="shrink-0">{subheader}</div>
      <div
        className={cn(
          "grid min-h-0 flex-1 overflow-hidden",
          single ? "grid-cols-1 grid-rows-1" : "grid-cols-1 grid-rows-2",
          "lg:grid-cols-[minmax(0,58%)_minmax(0,42%)] lg:grid-rows-1",
        )}
      >
        <div
          className={cn(
            "min-h-0 min-w-0 overflow-x-hidden overflow-y-auto overscroll-y-contain",
            single && mobileView === "preview" ? "hidden lg:block" : null,
          )}
          ref={builderRef}
        >
          {builder}
        </div>
        <div
          className={cn(
            "min-h-0 min-w-0 overflow-x-hidden overflow-y-auto overscroll-y-contain border-outline-variant lg:border-t-0 lg:border-l",
            single ? (mobileView === "builder" ? "hidden lg:block" : null) : "border-t",
          )}
        >
          {preview}
        </div>
      </div>
      {footer ? <div className="shrink-0">{footer}</div> : null}
    </div>
  );
}
