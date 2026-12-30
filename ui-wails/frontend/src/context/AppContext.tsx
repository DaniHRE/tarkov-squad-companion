import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { EventsOn } from '../../wailsjs/runtime/runtime';
import { GetStatus, GetUpdateStatus, DownloadUpdate, RestartApplication } from '../../wailsjs/go/main/App';
import type { Status } from '../types';
import { UpdateNotification } from '../components/UpdateNotification';

import { parseUpdateStatus } from '../types/updater';
import type { UpdateInfo, UpdateStatus } from '../types/updater';

interface AppContextType {
  status: Status | null;
  isLoading: boolean;
  error: string | null;
  refreshStatus: () => Promise<void>;
  updateInfo: UpdateInfo | null;
  updateStatus: UpdateStatus | null;
  refreshUpdateStatus: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppProvider({ children, initialStatus, initialError, initialUpdateStatus }: {
  children: ReactNode;
  initialStatus: Status | null;
  initialError: string | null;
  initialUpdateStatus: UpdateStatus | null;
}) {
  const [status, setStatus] = useState<Status | null>(initialStatus);
  const [isLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(initialUpdateStatus);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [isUpdateReady, setIsUpdateReady] = useState(false);

  const refreshStatus = async () => {
    try {
      const newStatus = await GetStatus();
      setStatus(newStatus);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch status');
      console.error('Failed to fetch status:', err);
    }
  };

  const updateStatusRequest = useRef(0);
  const refreshUpdateStatus = useCallback(async () => {
    const request = ++updateStatusRequest.current;
    try {
      const status = await GetUpdateStatus();
      const parsed = parseUpdateStatus(status);
      if (request === updateStatusRequest.current && parsed) setUpdateStatus(parsed);
    } catch (err) {
      console.error('Failed to fetch update status:', err);
    }
  }, []);

  const handleUpdate = async () => {
    if (!updateInfo) return;
    try {
      await DownloadUpdate(updateInfo.version);
    } catch (err) {
      console.error('Failed to download update:', err);
    }
  };

  const handleRestart = async () => {
    try {
      await RestartApplication();
      // Application will restart, so no further action needed
    } catch (err) {
      console.error('Failed to restart application:', err);
    }
  };

  useEffect(() => {
    // Coalesce bursts from startup and screenshot processing into one Wails call.
    let statusRefreshTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleStatusRefresh = () => {
      if (statusRefreshTimer) clearTimeout(statusRefreshTimer);
      statusRefreshTimer = setTimeout(() => {
        statusRefreshTimer = undefined;
        void refreshStatus();
      }, 100);
    };
    // Listen for integration events
    const cleanupFunctions = [
      EventsOn('integration:started', scheduleStatusRefresh),
      EventsOn('integration:stopped', scheduleStatusRefresh),
      EventsOn('integration:connected', scheduleStatusRefresh),
      EventsOn('integration:disconnected', scheduleStatusRefresh),
      EventsOn('integration:mapDetected', scheduleStatusRefresh),
      EventsOn('integration:screenshotProcessed', scheduleStatusRefresh),
      EventsOn('integration:questStatusChanged', scheduleStatusRefresh),

      // Update events
      EventsOn('update:available', (info: UpdateInfo) => {
        setUpdateInfo(info);
        setShowUpdateModal(true);
        setIsUpdateReady(false);
        refreshUpdateStatus();
      }),
      EventsOn('update:downloading', () => refreshUpdateStatus()),
      EventsOn('update:installing', () => refreshUpdateStatus()),
      EventsOn('update:ready', () => {
        setIsUpdateReady(true);
        refreshUpdateStatus();
      }),
    ];

    return () => {
      if (statusRefreshTimer) clearTimeout(statusRefreshTimer);
      ++updateStatusRequest.current;
      // Cleanup event listeners (if EventsOff is available)
      cleanupFunctions.forEach(cleanup => {
        if (typeof cleanup === 'function') cleanup();
      });
    };
  }, []);

  return (
    <AppContext.Provider value={{
      status,
      isLoading,
      error,
      refreshStatus,
      updateInfo,
      updateStatus,
      refreshUpdateStatus,
    }}>
      {children}

      {/* Update Notification Modal */}
      <UpdateNotification
        isOpen={showUpdateModal}
        onClose={() => setShowUpdateModal(false)}
        updateInfo={updateInfo}
        onUpdate={handleUpdate}
        onRestart={handleRestart}
        isDownloading={updateStatus?.downloading || false}
        isInstalling={updateStatus?.installing || false}
        isUpdateReady={isUpdateReady}
        downloadProgress={updateStatus?.downloadProgress || 0}
        error={updateStatus?.error || ''}
        currentVersion={updateStatus?.currentVersion}
      />
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
