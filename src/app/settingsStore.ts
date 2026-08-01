import { create } from "zustand";

export const DEFAULT_EVENT_RETENTION = 10_000;

interface SettingsState {
  autoScroll: boolean;
  eventRetention: number;
  setAutoScroll: (autoScroll: boolean) => void;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  autoScroll: true,
  eventRetention: DEFAULT_EVENT_RETENTION,
  setAutoScroll: (autoScroll) => set({ autoScroll }),
}));
