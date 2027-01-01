// Type definitions for Tarkov Squad Companion

export interface Config {
  remoteId: string;
  manualMapOverride?: string;
  screenshotDir: string;
  logsDir: string;
  autoConnect: boolean;
  autoProcessExisting: boolean;
  positionUpdateThrottleMs: number;
  debugLogging: boolean;
  darkMode: boolean;
  showMapPreferencesButton?: boolean;
  enableQuestTracking: boolean;
  tarkovTrackerUrl: string;
  tarkovTrackerToken: string;
  tarkovTrackerGameMode: string; // "pvp" or "pve"
  monitorOptions: {
    debounceTimeMs: number;
    ignoreInitial: boolean;
  };
  reconnectOptions: {
    reconnectIntervalMs: number;
    maxReconnectAttempts: number;
  };
  updateSettings: {
    enableAutoCheck: boolean;
    checkIntervalHours: number;
    updateChannel: 'stable' | 'beta';
  };
  setupComplete: boolean;
}

export interface Status {
  isRunning: boolean;
  isConfigured: boolean;
  hasScreenshotDir: boolean;
  hasLogsDir: boolean;
  initialized: boolean;
  connected: boolean;
  monitoring: boolean;
  currentMap: string;
  currentNormalizedMap: string;
  manualMapOverride?: string;
  lastPosition?: PositionData;
  lastUpdate: string;
  screenshot: {
    isMonitoring: boolean;
    processedCount: number;
    pendingCount: number;
  };
  websocket: {
    totalReconnects: number;
    lastPingTime: string;
    connectionUptime: string;
    connectionStartTime?: string;
  };
  questTracking: {
    enabled: boolean;
    configured: boolean;
  };
}

export interface PositionData {
  x: number;
  y: number;
  z: number;
  rotation: number;
  map: string;
  source: string;
  confidence: number;
  filepath: string;
  timestamp: string;
  processed: boolean;
}

export interface LogEntry {
  timestamp: string;
  level: string;
  message: string;
}

export interface LogStats {
  total: number;
  info: number;
  warning: number;
  error: number;
  debug: number;
}

export interface MapInfo {
  id: string;
  displayName: string;
}

export type LogLevel = 'info' | 'warning' | 'error' | 'debug' | 'all';

// TarkovTracker API Types
export interface TarkovTrackerProgress {
  data: {
    playerLevel: number;
    gameEdition: number;
    pmcFaction: string;
    displayName: string;
    userId: string;
    tasksProgress: TaskProgress[];
    taskObjectivesProgress: TaskObjectiveProgress[];
    hideoutModulesProgress: HideoutModuleProgress[];
    hideoutPartsProgress: HideoutPartProgress[];
  };
  meta: {
    self: string;
  };
}

export interface TaskProgress {
  id: string;
  complete: boolean;
  failed: boolean;
  invalid: boolean;
}

export interface TaskObjectiveProgress {
  id: string;
  count: number;
  complete: boolean;
  invalid: boolean;
}

export interface HideoutModuleProgress {
  id: string;
  complete: boolean;
}

export interface HideoutPartProgress {
  id: string;
  count: number;
  complete: boolean;
}

export interface QuestStats {
  completed: number;
  inProgress: number;
  failed: number;
  total: number;
}

export interface PlayerInfo {
  displayName: string;
  level: number;
  faction: string;
  gameEdition: string;
}

export type { UpdateInfo, UpdateStatus } from './types/updater';
