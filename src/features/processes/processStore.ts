import { create } from "zustand";
import type { ProcessInfo } from "../../types/domain";

interface ProcessState {
  processes: ProcessInfo[];
  selectedPid: number | null;
  search: string;
  loading: boolean;
  error: string | null;
  setProcesses: (processes: ProcessInfo[]) => void;
  select: (pid: number | null) => void;
  setSearch: (search: string) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
}

export const useProcessStore = create<ProcessState>((set, get) => ({
  processes: [],
  selectedPid: null,
  search: "",
  loading: true,
  error: null,
  setProcesses: (processes) => {
    const selectedPid = get().selectedPid;
    set({
      processes,
      selectedPid:
        selectedPid !== null &&
        processes.some((process) => process.pid === selectedPid)
          ? selectedPid
          : null,
      loading: false,
      error: null,
    });
  },
  select: (selectedPid) => set({ selectedPid }),
  setSearch: (search) => set({ search }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error, loading: false }),
}));
