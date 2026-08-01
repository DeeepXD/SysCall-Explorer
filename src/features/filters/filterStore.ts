import { create } from "zustand";
import {
  CATEGORIES,
  type EventCategory,
  type TraceFilters,
} from "../../types/domain";
import { toggleCategory } from "./filterEvents";

interface FilterState extends TraceFilters {
  setSyscall: (syscall: string) => void;
  setPid: (pid: string) => void;
  setText: (text: string) => void;
  toggleCategory: (category: EventCategory) => void;
  reset: () => void;
  snapshot: () => TraceFilters;
}

const initial: TraceFilters = {
  categories: [...CATEGORIES],
  syscall: "",
  pid: "",
  text: "",
};

export const useFilterStore = create<FilterState>((set, get) => ({
  ...initial,
  setSyscall: (syscall) => set({ syscall }),
  setPid: (pid) => set({ pid }),
  setText: (text) => set({ text }),
  toggleCategory: (category) =>
    set({ categories: toggleCategory(get().categories, category) }),
  reset: () => set(initial),
  snapshot: () => {
    const { categories, syscall, pid, text } = get();
    return { categories, syscall, pid, text };
  },
}));
