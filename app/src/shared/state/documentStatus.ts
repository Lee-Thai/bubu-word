import { create } from "zustand";

interface DocumentStatus {
  /** File name without extension. Null for a document that was never saved. */
  name: string | null;
  dirty: boolean;
  /** Counts edits, to notice changes made while a save is running. */
  revision: number;
  /** Time of the last recovery copy. */
  autosavedAt: Date | null;
  reset: (name: string | null, dirty?: boolean) => void;
  markChanged: () => void;
  markSaved: (name: string, revision: number) => void;
  markAutosaved: (at: Date) => void;
}

export const useDocumentStatus = create<DocumentStatus>((set) => ({
  name: null,
  dirty: false,
  revision: 0,
  autosavedAt: null,
  reset: (name, dirty = false) =>
    set({ name, dirty, revision: 0, autosavedAt: null }),
  markChanged: () => set((s) => ({ dirty: true, revision: s.revision + 1 })),
  markSaved: (name, revision) =>
    set((s) => ({ name, dirty: s.revision !== revision, autosavedAt: null })),
  markAutosaved: (autosavedAt) => set({ autosavedAt }),
}));
