import { useCallback, useEffect, useState } from 'react';
import { sendRuntimeMessage } from '../../core/messaging/bus.ts';
import {
  getLocalState,
  getSyncConfig,
  subscribeStorage,
} from '../../core/storage/repo.ts';
import {
  DEFAULT_LOCAL_STORAGE,
  DEFAULT_SYNC_STORAGE,
  type LocalStorageSchema,
  type SyncStorageSchema,
} from '../../core/storage/schema.ts';

export interface UseQBriefStateResult {
  sync: SyncStorageSchema;
  local: LocalStorageSchema;
  loading: boolean;
  refreshing: boolean;
  refreshNow: (queueId?: string) => Promise<void>;
  markRead: (issueKeys: string[]) => Promise<void>;
  markAllRead: (queueId?: string) => Promise<void>;
}

export function useQBriefState(): UseQBriefStateResult {
  const [sync, setSync] = useState<SyncStorageSchema>(DEFAULT_SYNC_STORAGE);
  const [local, setLocal] = useState<LocalStorageSchema>(DEFAULT_LOCAL_STORAGE);
  const [loading, setLoading] = useState(true);
  const [manualRefreshing, setManualRefreshing] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadInitial(): Promise<void> {
      try {
        const [initialSync, initialLocal] = await Promise.all([
          getSyncConfig(),
          getLocalState(),
        ]);
        if (!cancelled) {
          setSync(initialSync);
          setLocal(initialLocal);
        }
      } catch (err) {
        console.error('Failed to load Q Brief state:', err);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadInitial();

    const unsubscribe = subscribeStorage(
      (nextSync) => {
        if (!cancelled) {
          setSync(nextSync);
        }
      },
      (nextLocal) => {
        if (!cancelled) {
          setLocal(nextLocal);
        }
      },
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const refreshNow = useCallback(async (queueId?: string): Promise<void> => {
    setManualRefreshing(true);
    try {
      await sendRuntimeMessage({
        type: 'POLL_NOW',
        ...(queueId ? { queueId } : {}),
      });
    } finally {
      setManualRefreshing(false);
    }
  }, []);

  const markRead = useCallback(async (issueKeys: string[]): Promise<void> => {
    if (issueKeys.length === 0) return;
    await sendRuntimeMessage({
      type: 'MARK_READ',
      issueKeys,
    });
  }, []);

  const markAllRead = useCallback(async (queueId?: string): Promise<void> => {
    await sendRuntimeMessage({
      type: 'MARK_ALL_READ',
      ...(queueId ? { queueId } : {}),
    });
  }, []);

  const refreshing = manualRefreshing || local.syncState.status === 'syncing';

  return {
    sync,
    local,
    loading,
    refreshing,
    refreshNow,
    markRead,
    markAllRead,
  };
}
