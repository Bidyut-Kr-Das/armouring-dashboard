"use client";

import { Settings2, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, IconButton } from "@/components/table/ui";

// Apple's drawer/sheet spring is damping 0.8; a button-opened sheet carries no flick, so it settles without overshoot.
const SPRING = { type: "spring", bounce: 0, duration: 0.35 } as const;

/**
 * A side sheet the page opens and closes itself (`open`, `onClose`): e.g. a table row's detail. Native <dialog>: focus
 * stays inside, Escape and the scrim close it. Enters from the right and leaves the same way; reduced motion fades.
 * `bare`: the children scroll their own body, e.g. to keep a Save bar under it.
 */
export function Sheet({ open, onClose, title, header, bare, wide, width = "32rem", children }: { open: boolean; onClose: () => void; title: string; header?: ReactNode; /** The children lay out and scroll the body themselves (e.g. a form with its own Save bar). */ bare?: boolean; wide?: boolean; /** Column width when not `wide`. */ width?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault(); // Escape: animate out first, then close
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 backdrop:bg-transparent"
    >
      <AnimatePresence onExitComplete={() => ref.current?.close()}>
        {open && (
          <>
            <motion.div
              key="scrim"
              aria-hidden
              className="scrim pointer-events-none fixed inset-0"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduce ? 0.15 : 0.25 }}
            />
            <motion.section
              key="sheet"
              className="dlg fixed inset-y-0 right-0 flex flex-col"
              style={{ transition: "none", width: `min(${wide ? "110rem" : width}, 100vw)` }}
              initial={reduce ? { opacity: 0 } : { x: "100%" }}
              animate={reduce ? { opacity: 1 } : { x: 0 }}
              exit={reduce ? { opacity: 0 } : { x: "100%" }}
              transition={reduce ? { duration: 0.15 } : SPRING}
            >
              <header className="flex shrink-0 items-start gap-2 border-b px-5 py-4">
                <div className="min-w-0 flex-1">{header ?? <h2 className="text-lg font-semibold">{title}</h2>}</div>
                <IconButton label="Close" onClick={onClose}>
                  <X className="size-4" />
                </IconButton>
              </header>
              <div data-sheet-body={bare ? undefined : ""} className={bare ? "flex min-h-0 flex-1 flex-col" : "min-h-0 flex-1 space-y-6 overflow-y-auto p-5"}>{children}</div>
            </motion.section>
          </>
        )}
      </AnimatePresence>
    </dialog>
  );
}

/**
 * A side sheet for a page's setup (rules, contacts): the page shows its work, setup is one button away
 * (user, 10-Dec-26). Native <dialog>: focus stays inside, Escape and the scrim close it. Enters from the right and
 * leaves the same way (spatial consistency); reduced motion fades instead.
 */
export function SettingsSheet({
  title = "Settings",
  label = "Settings",
  icon = <Settings2 className="size-3.5" aria-hidden />,
  size,
  wide,
  disabled,
  children,
}: {
  title?: string;
  label?: string;
  /** The opening button's icon, size and state: for a sheet that is a form of one table row (GTP title block, GTP mail). */
  icon?: ReactNode;
  size?: "sm" | "md";
  /** Nearly the whole window instead of a narrow column: for a sheet that shows documents side by side (GTP preview). */
  wide?: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size={size} disabled={disabled} onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}>
        {icon}
        {label}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title} wide={wide}>
        {children}
      </Sheet>
    </>
  );
}
