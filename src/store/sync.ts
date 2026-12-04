import { create } from 'zustand';

/** State of the device sync, for the Settings screen and the Home icon. */
export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'error';

/** Errors the user must act on (the others are retried by themselves). */
export type SyncProblem =
  | 'code-changed' // the vault is gone: the code was changed on another device
  | 'disconnected' // this device was disconnected from another one
  | 'unauthorized'
  | 'clock' // this device's clock is more than a day off
  | 'other';

type SyncState = {
  status: SyncStatus;
  problem?: SyncProblem;
  lastSyncAt: number | null;
  /** Changes made here and not yet sent. */
  pending: number;
  /** Bumped to ask the background loop for a sync now (e.g. after setting it up). */
  requested: number;
  set: (state: Partial<Omit<SyncState, 'set' | 'request'>>) => void;
  request: () => void;
};

export const useSyncStore = create<SyncState>((set) => ({
  status: 'off',
  lastSyncAt: null,
  pending: 0,
  requested: 0,
  set: (state) => set(state),
  request: () => set((s) => ({ requested: s.requested + 1 })),
}));
