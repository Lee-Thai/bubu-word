import { create } from "zustand";

export const ZOOM = { min: 0.5, max: 2, step: 0.1 } as const;

interface UiState {
  zoom: number;
  findPanel: "closed" | "find" | "replace";
  dialog: "none" | "about" | "update";
  setZoom: (zoom: number) => void;
  setFindPanel: (panel: UiState["findPanel"]) => void;
  setDialog: (dialog: UiState["dialog"]) => void;
}

export const useUi = create<UiState>((set) => ({
  zoom: 1,
  findPanel: "closed",
  dialog: "none",
  setZoom: (zoom) =>
    set({ zoom: Math.round(Math.min(ZOOM.max, Math.max(ZOOM.min, zoom)) * 100) / 100 }),
  setFindPanel: (findPanel) => set({ findPanel }),
  setDialog: (dialog) => set({ dialog }),
}));
