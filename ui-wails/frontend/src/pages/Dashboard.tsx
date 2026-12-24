import React, { useState, useEffect } from 'react';
import {
  PlayIcon,
  StopIcon,
  ArrowPathIcon,
  GlobeAltIcon,
  MapIcon,
  CheckCircleIcon,
  XCircleIcon,
  UserIcon,
  UserGroupIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';
import { useApp } from '../context/AppContext';
import { getSupabaseClient } from '../lib/supabase';
import { getPartySnapshot, type SupabasePartySnapshot } from '../lib/party';
import {
  StartIntegration,
  StopIntegration,
  OpenTarkovDevBrowser,
  OpenMapWindow,
  GetAvailableMaps,
  SetManualMapOverride,
  ClearManualMapOverride,
  GetQuestProgress,
  GetConfig,
} from '../../wailsjs/go/main/App';
import { EventsOn } from '../../wailsjs/runtime/runtime';
import { NoticeBanner } from '../components/NoticeBanner';
import { DismissNotice, GetActiveNotices } from '../../wailsjs/go/main/App';
import type { notice } from '../../wailsjs/go/models';
import { cn, formatTimestamp, formatDuration } from '../utils';
import type { MapInfo, TarkovTrackerProgress, QuestStats, PlayerInfo } from '../types';
import { Button, Card, Badge, StatusIndicator } from '../components/ui';

export function Dashboard() {
  const { status, refreshStatus } = useApp();
  const [isStarting, setIsStarting] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [availableMaps, setAvailableMaps] = useState<MapInfo[]>([]);
  const [showMapSelector, setShowMapSelector] = useState(false);
  const [selectedMap, setSelectedMap] = useState('');
  const [notices, setNotices] = useState<notice.Notice[]>([]);
  const [mapError, setMapError] = useState<string | null>(null);
  const [trackerProgress, setTrackerProgress] = useState<TarkovTrackerProgress | null>(null);
  const [isLoadingTracker, setIsLoadingTracker] = useState(false);
  const [trackerError, setTrackerError] = useState<string | null>(null);
  const [partySnapshot, setPartySnapshot] = useState<SupabasePartySnapshot | null>(null);
  const [remoteId, setRemoteId] = useState<string>('');

  // Helper: Get game edition name from number
  const getEditionName = (edition: number): string => {
    const editions: Record<number, string> = {
      1: 'Standard',
      2: 'Left Behind',
      3: 'Prepare for Escape',
      4: 'Edge of Darkness',
      5: 'The Unheard',
    };
    return editions[edition] || 'Unknown';
  };

  // Helper: Calculate quest statistics
  const calculateQuestStats = (progress: TarkovTrackerProgress | null): QuestStats => {
    if (!progress || !progress.data.tasksProgress) {
      return { completed: 0, inProgress: 0, failed: 0, total: 0 };
    }

    const validTasks = progress.data.tasksProgress.filter((t) => !t.invalid);
    return {
      completed: validTasks.filter((t) => t.complete && !t.failed).length,
      inProgress: validTasks.filter((t) => !t.complete && !t.failed).length,
      failed: validTasks.filter((t) => t.failed).length,
      total: validTasks.length,
    };
  };

  // Helper: Get player info
  const getPlayerInfo = (progress: TarkovTrackerProgress | null): PlayerInfo | null => {
    if (!progress) return null;

    return {
      displayName: progress.data.displayName || 'Unknown',
      level: progress.data.playerLevel || 0,
      faction: progress.data.pmcFaction || 'Unknown',
      gameEdition: getEditionName(progress.data.gameEdition),
    };
  };

  // Load TarkovTracker progress
  const loadTrackerProgress = async () => {
    setIsLoadingTracker(true);
    setTrackerError(null);
    try {
      const result = await GetQuestProgress();
      setTrackerProgress(result as unknown as TarkovTrackerProgress);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to load progress';
      setTrackerError(errorMessage);
      console.error('Failed to load tracker progress:', err);
    } finally {
      setIsLoadingTracker(false);
    }
  };

  // Load tracker progress on mount if quest tracking is enabled
  useEffect(() => {
    if (status?.questTracking?.enabled && status?.questTracking?.configured) {
      loadTrackerProgress();
    }
  }, [status?.questTracking?.enabled, status?.questTracking?.configured]);

  // Load authenticated party state from Supabase; the legacy local party service is not authoritative.
  useEffect(() => {
    const client = getSupabaseClient();
    let active = true;
    let userId = '';
    let interval: ReturnType<typeof setInterval> | undefined;
    let channel: ReturnType<typeof client.channel> | undefined;

    const refresh = async () => {
      if (!userId || !active) {
        if (active) setPartySnapshot(null);
        return;
      }
      try {
        const snapshot = await getPartySnapshot(client, userId);
        if (active) setPartySnapshot(snapshot);
      } catch {
        if (active) setPartySnapshot(null);
      }
    };
    const setUser = (nextUserId: string) => {
      if (!active || userId === nextUserId) return;
      userId = nextUserId;
      if (channel) void client.removeChannel(channel);
      if (interval) clearInterval(interval);
      channel = undefined;
      setPartySnapshot(null);
      if (!userId) return;
      void refresh();
      interval = setInterval(() => { void refresh(); }, 5000);
      channel = client.channel(`dashboard-party-${userId}`, { config: { private: true } })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'party_members' }, () => { void refresh(); })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'raid_sessions' }, () => { void refresh(); })
        .subscribe((status, error) => {
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            console.error('Dashboard party Realtime subscription failed:', error);
          }
        });
    };

    void client.auth.getSession().then(({ data }) => {
      if (active) setUser(data.session?.user.id ?? '');
    });
    const { data } = client.auth.onAuthStateChange((_event, session) => setUser(session?.user.id ?? ''));
    return () => {
      active = false;
      data.subscription.unsubscribe();
      if (interval) clearInterval(interval);
      if (channel) void client.removeChannel(channel);
    };
  }, []);

  // Load remote ID from config, and update live when captured from map
  useEffect(() => {
    GetConfig().then((cfg) => {
      if (cfg?.remoteId && cfg.remoteId !== 'your_remote_id_here') {
        setRemoteId(cfg.remoteId);
      }
    }).catch(() => {});

    const unsub = EventsOn('config:remoteIdUpdated', (id: string) => {
      if (id) setRemoteId(id);
    });
    return () => { unsub(); };
  }, []);

  useEffect(() => {
    let active = true;
    GetAvailableMaps()
      .then((maps) => { if (active) setAvailableMaps(maps as unknown as MapInfo[]); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  // Load status notices published via notices/status.json (no release needed)
  useEffect(() => {
    GetActiveNotices()
      .then((active) => setNotices(active ?? []))
      .catch(() => setNotices([]));
    const unsub = EventsOn('notice:updated', (active: notice.Notice[]) => {
      setNotices(active ?? []);
    });
    return () => { unsub(); };
  }, []);

  const handleDismissNotice = (id: string) => {
    DismissNotice(id).catch((err) => console.error('Failed to dismiss notice:', err));
  };

  // Calculate derived data
  const questStats = calculateQuestStats(trackerProgress);
  const playerInfo = getPlayerInfo(trackerProgress);

  // Load available maps when selector is opened
  const handleOpenMapSelector = async () => {
    try {
      const maps = await GetAvailableMaps();
      setAvailableMaps(maps as unknown as MapInfo[]);
      setShowMapSelector(true);
    } catch (err) {
      console.error('Failed to load maps:', err);
    }
  };

  const handleSetMap = async (mapId: string) => {
    setMapError(null);
    try {
      await SetManualMapOverride(mapId);
      setSelectedMap(mapId);
      await refreshStatus();
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to set map';
      setMapError(errorMessage);
      console.error('Failed to set map:', err);
    }
  };

  const handleClearMap = async () => {
    setMapError(null);
    try {
      await ClearManualMapOverride();
      setSelectedMap('');
      await refreshStatus();
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to clear map';
      setMapError(errorMessage);
      console.error('Failed to clear map:', err);
    }
  };

  const handleStart = async () => {
    setIsStarting(true);
    try {
      await StartIntegration();
      await refreshStatus();
    } catch (err) {
      console.error('Failed to start:', err);
      alert(err instanceof Error ? err.message : 'Failed to start integration');
    } finally {
      setIsStarting(false);
    }
  };

  const handleStop = async () => {
    setIsStopping(true);
    try {
      await StopIntegration();
      await refreshStatus();
    } catch (err) {
      console.error('Failed to stop:', err);
    } finally {
      setIsStopping(false);
    }
  };

  const handleOpenBrowser = async () => {
    try {
      await OpenTarkovDevBrowser();
    } catch (err) {
      console.error('Failed to open browser:', err);
    }
  };

  const handleOpenMapWindow = async () => {
    try {
      await OpenMapWindow();
    } catch (err) {
      console.error('Failed to open map window:', err);
    }
  };

  const isRunning = status?.isRunning || false;
  const isConnected = status?.connected || false;
  const currentMapId = normalizeMapKey(status?.currentNormalizedMap || status?.manualMapOverride || status?.currentMap || '');
  const currentMap = currentMapId
    ? availableMaps.find((map) => map.id === currentMapId)?.displayName ?? formatMapLabel(currentMapId)
    : 'None';

  return (
    <main className="min-h-full px-5 py-5 text-shell-text md:px-7 md:py-6">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-2xl font-semibold leading-tight tracking-tight text-shell-text">Dashboard</h1>
          <p className="mt-1 text-sm text-shell-muted">Shared map and squad session</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex min-h-9 items-center border border-shell-border bg-shell-panel px-3">
            <StatusIndicator
              status={isConnected ? 'success' : isRunning ? 'warning' : 'offline'}
              label={isConnected ? 'Connected' : isRunning ? 'Connecting' : 'Integration stopped'}
              size="sm"
              pulse={false}
            />
          </div>
          {remoteId && <span className="text-xs text-shell-muted">Remote ID <code className="ml-1 text-shell-text">{remoteId}</code></span>}
        </div>
      </header>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(16rem,0.85fr)]" aria-label="Map and session">
        <div className="flex min-h-[250px] flex-col border border-shell-border bg-shell-panel p-5 md:min-h-[285px]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-shell-text">Current map</h2>
              <p className="mt-1 text-sm text-shell-muted">{currentMap === 'None' ? 'No map detected yet' : currentMap}</p>
            </div>
            <MapIcon aria-hidden="true" className="h-5 w-5 shrink-0 text-shell-focus" />
          </div>
          <div className="my-5 grid min-h-[170px] flex-1 grid-cols-1 items-center gap-4 border-y border-shell-border/70 py-4 sm:grid-cols-[minmax(0,1.05fr)_minmax(10rem,0.95fr)]">
            {currentMapId ? (
              <MapPreview mapId={currentMapId} mapName={currentMap} />
            ) : (
              <div className="flex min-h-36 items-center justify-center bg-shell-bg text-sm text-shell-muted">No map image available yet</div>
            )}
            <div>
              <p className="text-sm font-medium text-shell-text">
                {currentMapId ? `Session map: ${currentMap}` : 'Map state will appear here'}
              </p>
              <p className="mt-1 max-w-[54ch] text-sm text-shell-muted">
                {isConnected
                  ? 'Position tracking is connected. Open the shared map to view the live session.'
                  : isRunning
                    ? 'Waiting for the map connection. You can still open the map or select a map manually.'
                    : 'Start tracking to share session state, or open the map window to prepare your squad.'}
              </p>
              {currentMapId && <p className="mt-2 text-xs text-shell-muted">Map artwork by The Hideout contributors</p>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={handleOpenMapWindow} className="dashboard-map-action">
              <MapIcon aria-hidden="true" className="h-4 w-4" /> Open shared map
            </button>
            <Button onClick={handleOpenBrowser} variant="ghost" size="sm" icon={<GlobeAltIcon className="h-4 w-4" />}>
              tarkov.dev
            </Button>
            {status?.manualMapOverride && (
              <Button onClick={handleClearMap} variant="ghost" size="sm" icon={<ArrowPathIcon className="h-4 w-4" />}>
                Clear manual map
              </Button>
            )}
          </div>
          {isRunning && !status?.currentNormalizedMap && (
            <div className="mt-4 border-t border-shell-border pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-shell-muted">Automatic map detection is unavailable. Choose a map manually for offline/local play.</p>
                {!showMapSelector && <Button onClick={handleOpenMapSelector} variant="secondary" size="sm">Select map</Button>}
              </div>
              {!isConnected && <p className="mt-2 text-sm text-error">Map changes will not reach tarkov.dev until the connection is active.</p>}
              {showMapSelector && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Select a map"
                    value={selectedMap}
                    onChange={(e) => handleSetMap(e.target.value)}
                    className="glass-input min-h-9 min-w-48 px-3 py-1.5 text-sm text-text-primary focus:ring-2 focus:ring-warning/50"
                  >
                    <option value="">Select a map...</option>
                    {availableMaps.map((map) => <option key={map.id} value={map.id}>{map.displayName}</option>)}
                  </select>
                  {selectedMap && <Button onClick={handleClearMap} variant="ghost" size="sm">Clear selection</Button>}
                  {mapError && <span role="alert" className="text-sm text-error">{mapError}</span>}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col border border-shell-border bg-shell-panel p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-shell-text">Session tracking</h2>
            <span className="text-xs text-shell-muted">{isConnected ? 'Live' : isRunning ? 'Waiting' : 'Idle'}</span>
          </div>
          <p className="mt-1 text-sm text-shell-muted">Control position sync and local monitoring.</p>
          {!isRunning ? (
            <Button onClick={handleStart} disabled={isStarting} loading={isStarting} className="dashboard-session-action mt-5 w-full" icon={<PlayIcon className="h-4 w-4" />}>
              {isStarting ? 'Starting…' : 'Start tracking'}
            </Button>
          ) : (
            <Button onClick={handleStop} disabled={isStopping} loading={isStopping} variant="danger" className="mt-5 w-full" icon={<StopIcon className="h-4 w-4" />}>
              {isStopping ? 'Stopping…' : 'Stop tracking'}
            </Button>
          )}
          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-shell-border pt-4 text-sm">
            <dt className="text-shell-muted">Connection</dt><dd className="text-right text-shell-text">{isConnected ? 'Connected' : isRunning ? 'Connecting' : 'Stopped'}</dd>
            <dt className="text-shell-muted">Uptime</dt><dd className="text-right text-shell-text">{status?.websocket?.connectionUptime ? formatDuration(status.websocket.connectionUptime) : '—'}</dd>
            <dt className="text-shell-muted">Screenshots</dt><dd className="text-right text-shell-text">{status?.screenshot?.processedCount?.toString() || '0'} processed</dd>
            <dt className="text-shell-muted">Last update</dt><dd className="text-right text-shell-text">{status?.lastUpdate ? formatTimestamp(status.lastUpdate) : 'Never'}</dd>
          </dl>
          {partySnapshot?.partyId && (
            <div className="mt-5 border-t border-shell-border pt-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-shell-text">
                    <UserGroupIcon aria-hidden="true" className="h-4 w-4 text-shell-focus" /> Squad active
                    {partySnapshot.isLeader && <Badge>Host</Badge>}
                  </h3>
                  <p className="mt-1 text-sm text-shell-muted">{partySnapshot.members.length} {partySnapshot.members.length === 1 ? 'member' : 'members'}</p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => window.location.href = '#/party'}>Manage</Button>
              </div>
            </div>
          )}
          {status?.questTracking?.enabled && (
            <div className="mt-5 border-t border-shell-border pt-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-shell-text">
                  <CheckCircleIcon aria-hidden="true" className="h-4 w-4 text-shell-focus" /> Quest progress
                </h3>
                {status.questTracking.configured && (
                  <Button onClick={loadTrackerProgress} disabled={isLoadingTracker} loading={isLoadingTracker} variant="ghost" size="sm" aria-label="Refresh quest progress">
                    <ArrowPathIcon aria-hidden="true" className="h-4 w-4" />
                  </Button>
                )}
              </div>
              {!status.questTracking.configured ? (
                <p className="mt-2 text-sm text-shell-muted">TarkovTracker is not configured.</p>
              ) : trackerError && !trackerProgress ? (
                <p role="alert" className="mt-2 text-sm text-error">Quest progress could not be loaded.</p>
              ) : isLoadingTracker && !trackerProgress ? (
                <p role="status" className="mt-2 text-sm text-shell-muted">Loading quest progress…</p>
              ) : trackerProgress ? (
                <p className="mt-2 text-sm text-shell-muted">
                  <span className="font-medium text-shell-text">{questStats.completed}</span> of {questStats.total} tracked quests complete
                </p>
              ) : (
                <p className="mt-2 text-sm text-shell-muted">Quest progress is not available yet.</p>
              )}
            </div>
          )}
        </div>
      </section>

      <div className="mt-5">
        <NoticeBanner notices={notices} onDismiss={handleDismissNotice} />
      </div>

      {/* Connection Info */}
      {isRunning && (
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          <InfoPanel
            title="WebSocket Status"
            items={[
              { label: 'Connected', value: isConnected ? 'Yes' : 'No', status: isConnected ? 'success' : 'error' },
              { label: 'Total Reconnects', value: status?.websocket?.totalReconnects?.toString() || '0' },
              {
                label: 'Last Ping',
                value: status?.websocket?.lastPingTime ? formatTimestamp(status.websocket.lastPingTime) : 'Never',
              },
            ]}
          />

          <InfoPanel
            title="Screenshot Monitoring"
            items={[
              {
                label: 'Monitoring',
                value: status?.screenshot?.isMonitoring ? 'Active' : 'Inactive',
                status: status?.screenshot?.isMonitoring ? 'success' : 'error',
              },
              { label: 'Processed', value: status?.screenshot?.processedCount?.toString() || '0' },
              { label: 'Pending', value: status?.screenshot?.pendingCount?.toString() || '0' },
            ]}
          />
        </div>
      )}

      {/* TarkovTracker Player Stats */}
      {status?.questTracking?.enabled && (
        <div className="mt-7">
          {/* Header with refresh button */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center">
              <UserIcon aria-hidden="true" className="mr-2 h-5 w-5 text-shell-focus" />
              <h2 className="text-lg font-semibold text-shell-text">Player stats</h2>
            </div>
            {status?.questTracking?.configured && (
              <Button
                onClick={loadTrackerProgress}
                disabled={isLoadingTracker}
                loading={isLoadingTracker}
                variant="secondary"
                icon={<ArrowPathIcon className="w-5 h-5" />}
              >
                {isLoadingTracker ? 'Refreshing...' : 'Refresh'}
              </Button>
            )}
          </div>

          {/* Not configured message */}
          {!status?.questTracking?.configured && (
            <Card className="border-shell-border bg-shell-panel">
              <div className="flex items-start">
                <ExclamationTriangleIcon aria-hidden="true" className="mr-3 h-5 w-5 shrink-0 text-shell-focus" />
                <div>
                  <h3 className="text-sm font-semibold text-shell-text">TarkovTracker is not configured</h3>
                  <p className="mt-1 text-sm text-shell-muted">
                    Please configure your TarkovTracker API token in the Settings page to view player stats and quest
                    progress.
                  </p>
                  <p className="mt-2 text-sm text-shell-muted">
                    Visit{' '}
                    <a
                      href="https://tarkovtracker.org"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-shell-focus underline decoration-transparent underline-offset-2 transition-colors hover:decoration-current focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-shell-focus"
                    >
                      tarkovtracker.org
                    </a>{' '}
                    to generate an API token.
                  </p>
                </div>
              </div>
            </Card>
          )}

          {/* Loading state */}
          {isLoadingTracker && !trackerProgress && (
            <Card className="border-shell-border bg-shell-panel">
              <div className="flex items-center justify-center py-4">
                <ArrowPathIcon aria-hidden="true" className="mr-3 h-5 w-5 animate-spin text-shell-focus motion-reduce:animate-none" />
                <span role="status" className="text-sm text-shell-muted">Loading player stats…</span>
              </div>
            </Card>
          )}

          {/* Error state */}
          {trackerError && !trackerProgress && (
            <Card className="border-error/40 bg-shell-panel">
              <div className="flex items-start">
                <XCircleIcon aria-hidden="true" className="mr-3 h-5 w-5 shrink-0 text-error" />
                <div>
                  <h3 className="text-sm font-semibold text-shell-text">Failed to load stats</h3>
                  <p role="alert" className="mt-1 text-sm text-shell-muted">{trackerError}</p>
                </div>
              </div>
            </Card>
          )}

          {/* Stats panels */}
          {playerInfo && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <InfoPanel
                title="Player Info"
                items={[
                  { label: 'Name', value: playerInfo.displayName },
                  { label: 'Level', value: playerInfo.level.toString() },
                  { label: 'Faction', value: playerInfo.faction },
                  { label: 'Edition', value: playerInfo.gameEdition },
                ]}
              />

              <InfoPanel
                title="Quest Progress"
                items={[
                  {
                    label: 'Completed',
                    value: questStats.completed.toString(),
                    status: 'success',
                  },
                  {
                    label: 'Failed',
                    value: questStats.failed.toString(),
                    status: questStats.failed > 0 ? 'error' : undefined,
                  },
                  {
                    label: 'Total Tracked',
                    value: questStats.total.toString(),
                  },
                ]}
              />
            </div>
          )}
        </div>
      )}

      {/* Configuration Warning */}
      {!status?.isConfigured && (
        <Card className="mt-7 border-error/40 bg-shell-panel">
          <div className="flex items-start gap-3">
            <XCircleIcon aria-hidden="true" className="h-5 w-5 shrink-0 text-error" />
            <div>
              <h3 className="text-sm font-semibold text-shell-text">Configuration required</h3>
              <p className="mt-1 text-sm text-shell-muted">
                Please configure your Remote ID and screenshot directory in the Settings page before starting the
                integration.
              </p>
            </div>
          </div>
        </Card>
      )}
    </main>
  );
}

function formatMapLabel(mapId: string): string {
  if (mapId === 'ground-zero') return 'Ground Zero';
  return mapId
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function normalizeMapKey(mapId: string): string {
  const normalized = mapId.trim().toLowerCase().replace(/\s+/g, '-');
  const aliases: Record<string, string> = {
    bigmap: 'customs',
    rezervbase: 'reserve',
    rezerv_base: 'reserve',
    tarkovstreets: 'streets-of-tarkov',
    streets: 'streets-of-tarkov',
    laboratory: 'the-lab',
    labs: 'the-lab',
    groundzero: 'ground-zero',
    sandbox: 'ground-zero',
    sandbox_high: 'ground-zero',
  };
  const aliased = aliases[normalized] ?? normalized;
  return aliased.startsWith('factory') ? 'factory' : aliased;
}

function MapPreview({ mapId, mapName }: { mapId: string; mapName: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [mapId]);

  if (failed) {
    return <div className="flex min-h-36 items-center justify-center bg-shell-bg text-sm text-shell-muted">Map preview unavailable</div>;
  }

  return (
    <div className="flex min-h-36 items-center justify-center overflow-hidden bg-shell-bg p-2">
      <img
        src={`/map-previews/${encodeURIComponent(mapId)}.svg`}
        alt={`${mapName} top-down map preview`}
        className="max-h-40 w-full object-contain"
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

function InfoPanel({
  title,
  items,
}: {
  title: string;
  items: Array<{ label: string; value: string; status?: 'success' | 'error' }>;
}) {
  return (
    <section className="border border-shell-border bg-shell-panel p-4">
      <h3 className="mb-3 text-sm font-semibold text-shell-text">{title}</h3>
      <dl className="space-y-2 text-sm">
        {items.map((item) => (
          <div key={item.label} className="flex items-start justify-between gap-4">
            <dt className="text-shell-muted">{item.label}</dt>
            <dd className={cn('text-right font-medium', item.status === 'success' ? 'text-shell-focus' : item.status === 'error' ? 'text-error' : 'text-shell-text')}>
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
