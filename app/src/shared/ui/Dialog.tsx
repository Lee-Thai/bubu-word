import { useEffect, useRef, type ReactNode } from "react";

interface Props {
  title: string;
  onClose: () => void;
  children?: ReactNode;
  /** Buttons, from left to right. */
  actions: ReactNode;
}

/** Modal dialog. The native element traps focus and handles Escape. */
export function Dialog({ title, onClose, children, actions }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    // showModal focuses the first button; Enter should trigger the main one.
    const first = dialog.querySelector<HTMLElement>("[data-first]");
    (first ?? dialog.querySelector<HTMLElement>(".button-primary"))?.focus();
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h1>{title}</h1>
      <div className="dialog-body">{children}</div>
      <div className="dialog-actions">{actions}</div>
    </dialog>
  );
}
