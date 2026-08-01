import { create } from "zustand";

interface SelectionState {
  selectedEventId: string | null;
  selectEvent: (selectedEventId: string | null) => void;
}

export const useSelectionStore = create<SelectionState>((set) => ({
  selectedEventId: null,
  selectEvent: (selectedEventId) => set({ selectedEventId }),
}));
