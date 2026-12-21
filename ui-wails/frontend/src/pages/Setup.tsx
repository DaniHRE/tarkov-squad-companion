import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  ExclamationCircleIcon,
  FolderIcon,
  MapIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import {
  GetConfig,
  SaveConfig,
  GetDefaultScreenshotDir,
  GetDefaultLogsDir,
  OpenMapWindow,
} from '../../wailsjs/go/main/App';
import type { Config } from '../types';
import { TitleBar } from '../components/TitleBar';
import SquadCompanionLogo from '../assets/images/tarkov-squad-companion-icon.png';

const STEPS = [
  { id: 1, title: 'Overview', description: 'Your squad workspace' },
  { id: 2, title: 'Connect', description: 'Find local game files' },
  { id: 3, title: 'Ready', description: 'Review setup' },
];

export function Setup() {
  const [currentStep, setCurrentStep] = useState(1);
  const [config, setConfig] = useState<Config | null>(null);
  const [autoDetecting, setAutoDetecting] = useState(false);
  const [autoDetectDone, setAutoDetectDone] = useState(false);
  const [mapOpened, setMapOpened] = useState(false);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    void loadConfig();
  }, []);

  useEffect(() => {
    stepHeadingRef.current?.focus();
  }, [currentStep, config]);

  const loadConfig = async () => {
    try {
      const cfg = await GetConfig();
      setConfig(cfg as Config);
    } catch (err) {
      console.error('Failed to load config:', err);
    }
  };

  const handleAutoDetect = async () => {
    if (!config) return;
    setAutoDetecting(true);
    try {
      const [ssDir, logsDir] = await Promise.all([
        GetDefaultScreenshotDir().catch(() => ''),
        GetDefaultLogsDir().catch(() => ''),
      ]);
      const updated = { ...config };
      if (ssDir) updated.screenshotDir = ssDir;
      if (logsDir) updated.logsDir = logsDir;
      updated.autoConnect = true;
      setConfig(updated);
      setAutoDetectDone(true);
    } catch (err) {
      console.error('Auto-detect failed:', err);
    } finally {
      setAutoDetecting(false);
    }
  };

  const handleOpenMap = async () => {
    if (!config) return;
    try {
      await SaveConfig(config as any);
      await OpenMapWindow();
      setMapOpened(true);
    } catch (err) {
      console.error('Failed to open map:', err);
    }
  };

  const handleFinish = async () => {
    if (!config) return;
    try {
      const final = { ...config, setupComplete: true, autoConnect: true };
      await SaveConfig(final as any);
      window.location.href = '/';
    } catch (err) {
      console.error('Failed to save config:', err);
    }
  };

  if (!config) {
    return (
      <div className="flex h-full flex-col bg-shell-window">
        <TitleBar />
        <div className="flex flex-1 items-center justify-center px-6" role="status" aria-live="polite">
          <p className="text-sm text-shell-muted">Loading setup configuration…</p>
        </div>
      </div>
    );
  }

  const step = STEPS[currentStep - 1];
  const hasDirectories = Boolean(config.screenshotDir || config.logsDir);

  return (
    <div className="flex h-full flex-col bg-shell-window text-shell-text">
      <TitleBar onOpenMap={handleOpenMap} />

      <header className="shrink-0 border-b border-shell-border bg-shell-rail">
        <div className="mx-auto flex max-w-5xl items-center gap-5 px-5 py-3 sm:px-8">
          <div className="flex min-w-0 shrink-0 items-center gap-2.5">
            <img src={SquadCompanionLogo} alt="" aria-hidden="true" className="h-7 w-7" />
            <span className="hidden text-xs font-semibold text-shell-text sm:block">Tarkov Squad Companion</span>
          </div>
          <div className="min-w-0 flex-1" aria-label={`Setup step ${currentStep} of ${STEPS.length}: ${step.title}`}>
            <ol className="flex items-center gap-2" aria-label="Setup progress">
              {STEPS.map((item, index) => {
                const complete = currentStep > item.id;
                const active = currentStep === item.id;
                return (
                  <React.Fragment key={item.id}>
                    <li className="flex min-w-0 items-center gap-2" aria-current={active ? 'step' : undefined}>
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold ${
                          complete
                            ? 'border-shell-focus bg-shell-focus text-shell-window'
                            : active
                              ? 'border-shell-focus text-shell-text'
                              : 'border-shell-border text-shell-muted'
                        }`}
                      >
                        {complete ? <CheckCircleIcon aria-hidden="true" className="h-4 w-4" /> : item.id}
                      </span>
                      <span className={`hidden truncate text-xs sm:block ${active ? 'font-semibold text-shell-text' : 'text-shell-muted'}`}>
                        {item.title}
                      </span>
                    </li>
                    {index < STEPS.length - 1 && (
                      <li aria-hidden="true" className={`h-px min-w-3 flex-1 ${complete ? 'bg-shell-focus/70' : 'bg-shell-border'}`} />
                    )}
                  </React.Fragment>
                );
              })}
            </ol>
          </div>
          <span className="shrink-0 font-mono text-[11px] text-shell-muted">0{currentStep} / 0{STEPS.length}</span>
        </div>
      </header>

      <div className="setup-scroll-region min-h-0 flex-1 overflow-y-auto">
        <main className="mx-auto flex min-h-full w-full max-w-5xl flex-col px-5 py-7 sm:px-8 sm:py-9">
          {currentStep === 1 && (
            <section className="grid flex-1 content-center gap-8 md:grid-cols-[minmax(0,1.05fr)_minmax(250px,0.8fr)] md:gap-14">
              <div className="max-w-xl">
                <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-shell-focus">Squad workspace · Setup</p>
                <h1 ref={stepHeadingRef} tabIndex={-1} className="max-w-lg text-3xl font-semibold leading-tight tracking-tight text-shell-text outline-none sm:text-4xl">
                  Coordinate the raid from one shared map.
                </h1>
                <p className="mt-4 max-w-lg text-sm leading-6 text-shell-muted sm:text-base">
                  Keep your squad together, follow quest progress, and see where everyone is while you play.
                </p>
                <button type="button" onClick={() => setCurrentStep(2)} className="setup-primary-action mt-7">
                  Set up your workspace <ArrowRightIcon aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>

              <div className="self-center border-y border-shell-border">
                <div className="flex gap-3 border-b border-shell-border py-4">
                  <MapIcon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-shell-focus" />
                  <div>
                    <h2 className="text-sm font-semibold">A shared map for the squad</h2>
                    <p className="mt-1 text-xs leading-5 text-shell-muted">Bring party markers and map context into one live view.</p>
                  </div>
                </div>
                <div className="flex gap-3 border-b border-shell-border py-4">
                  <ShieldCheckIcon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-shell-focus" />
                  <div>
                    <h2 className="text-sm font-semibold">Position tracking</h2>
                    <p className="mt-1 text-xs leading-5 text-shell-muted">Sync position from local Tarkov screenshots.</p>
                  </div>
                </div>
                <div className="flex gap-3 py-4">
                  <FolderIcon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-shell-focus" />
                  <div>
                    <h2 className="text-sm font-semibold">Quests and local activity</h2>
                    <p className="mt-1 text-xs leading-5 text-shell-muted">Keep quest providers, logs, and screenshots close at hand.</p>
                  </div>
                </div>
              </div>
            </section>
          )}

          {currentStep === 2 && (
            <section className="flex flex-1 flex-col" aria-labelledby="connect-heading">
              <div className="mb-7">
                <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-shell-focus">Step 02 · Local connection</p>
                <h1 ref={stepHeadingRef} id="connect-heading" tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none sm:text-3xl">Connect your session</h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-shell-muted">Set the local folders used for position tracking. You can change them later in Settings.</p>
              </div>

              <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(230px,0.8fr)]">
                <section className="border-y border-shell-border" aria-labelledby="folders-heading">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-shell-border py-3">
                    <div>
                      <h2 id="folders-heading" className="text-sm font-semibold">Game folders</h2>
                      <p className="mt-1 text-xs text-shell-muted">Used to read screenshots and session logs locally.</p>
                    </div>
                    <button type="button" onClick={handleAutoDetect} disabled={autoDetecting} className="setup-secondary-action">
                      <FolderIcon aria-hidden="true" className="h-4 w-4" />
                      {autoDetecting ? 'Scanning…' : autoDetectDone ? 'Detect again' : 'Auto-detect'}
                    </button>
                  </div>
                  <dl className="divide-y divide-shell-border">
                    <div className="grid gap-1 py-3 sm:grid-cols-[110px_minmax(0,1fr)] sm:gap-4">
                      <dt className="text-xs font-medium text-shell-muted">Screenshots</dt>
                      <dd className="break-all font-mono text-xs leading-5 text-shell-text">{config.screenshotDir || 'Not found — choose a folder later in Settings'}</dd>
                    </div>
                    <div className="grid gap-1 py-3 sm:grid-cols-[110px_minmax(0,1fr)] sm:gap-4">
                      <dt className="text-xs font-medium text-shell-muted">Logs</dt>
                      <dd className="break-all font-mono text-xs leading-5 text-shell-text">{config.logsDir || 'Not found — choose a folder later in Settings'}</dd>
                    </div>
                  </dl>
                  {autoDetectDone && !hasDirectories && (
                    <p className="flex gap-2 border-t border-shell-border py-3 text-xs leading-5 text-shell-muted">
                      <ExclamationCircleIcon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-shell-focus" />
                      No folders were detected. Setup can continue; add the paths later from Settings.
                    </p>
                  )}
                  {autoDetectDone && hasDirectories && (
                    <p role="status" className="flex items-center gap-2 border-t border-shell-border py-3 text-xs text-shell-muted">
                      <CheckCircleIcon aria-hidden="true" className="h-4 w-4 text-shell-focus" /> Folder scan complete.
                    </p>
                  )}
                </section>

                <aside className="border-y border-shell-border" aria-label="Shared map connection">
                  <div className="border-b border-shell-border py-3">
                    <p className="text-xs font-medium text-shell-muted">Your Remote ID</p>
                    <p className="mt-1 break-all font-mono text-lg font-semibold tracking-wider text-shell-text">{config.remoteId}</p>
                    <p className="mt-1 text-xs leading-5 text-shell-muted">Use this ID to connect your squad to the shared map.</p>
                  </div>
                  <div className="py-3">
                    <button type="button" onClick={() => void handleOpenMap()} className="setup-secondary-action w-full justify-center">
                      <MapIcon aria-hidden="true" className="h-4 w-4" /> Open shared map
                    </button>
                    {mapOpened && (
                      <p role="status" className="mt-2 flex items-start gap-2 text-xs leading-5 text-shell-muted">
                        <CheckCircleIcon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-shell-focus" /> The map window opened with your Remote ID.
                      </p>
                    )}
                  </div>
                </aside>
              </div>

              <footer className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-shell-border pt-5">
                <button type="button" onClick={() => setCurrentStep(1)} className="setup-quiet-action">
                  <ArrowLeftIcon aria-hidden="true" className="h-4 w-4" /> Back
                </button>
                <button type="button" onClick={() => setCurrentStep(3)} className="setup-primary-action">
                  Review setup <ArrowRightIcon aria-hidden="true" className="h-4 w-4" />
                </button>
              </footer>
            </section>
          )}

          {currentStep === 3 && (
            <section className="flex flex-1 flex-col" aria-labelledby="ready-heading">
              <div className="mb-7">
                <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-shell-focus">Step 03 · Ready</p>
                <h1 ref={stepHeadingRef} id="ready-heading" tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none sm:text-3xl">Your squad workspace is ready.</h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-shell-muted">Your shared map and local tracking are ready to use. Review the setup before opening the dashboard.</p>
              </div>

              <div className="max-w-2xl border-y border-shell-border">
                <dl className="divide-y divide-shell-border">
                  <div className="grid gap-1 py-3 sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-5">
                    <dt className="text-xs font-medium text-shell-muted">Shared map ID</dt>
                    <dd className="break-all font-mono text-sm text-shell-text">{config.remoteId}</dd>
                  </div>
                  <div className="grid gap-1 py-3 sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-5">
                    <dt className="text-xs font-medium text-shell-muted">Screenshots</dt>
                    <dd className="text-sm text-shell-text">{config.screenshotDir ? 'Folder configured' : 'Can be configured later in Settings'}</dd>
                  </div>
                  <div className="grid gap-1 py-3 sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-5">
                    <dt className="text-xs font-medium text-shell-muted">Session logs</dt>
                    <dd className="text-sm text-shell-text">{config.logsDir ? 'Folder configured' : 'Can be configured later in Settings'}</dd>
                  </div>
                  <div className="grid gap-1 py-3 sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-5">
                    <dt className="text-xs font-medium text-shell-muted">Auto-connect</dt>
                    <dd className="text-sm text-shell-text">Enabled</dd>
                  </div>
                </dl>
              </div>

              <p className="mt-4 max-w-2xl text-xs leading-5 text-shell-muted">You can update these paths and other preferences from Settings at any time.</p>

              <footer className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-shell-border pt-5">
                <button type="button" onClick={() => setCurrentStep(2)} className="setup-quiet-action">
                  <ArrowLeftIcon aria-hidden="true" className="h-4 w-4" /> Back
                </button>
                <button type="button" onClick={() => void handleFinish()} className="setup-primary-action">
                  <CheckCircleIcon aria-hidden="true" className="h-4 w-4" /> Open dashboard
                </button>
              </footer>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
