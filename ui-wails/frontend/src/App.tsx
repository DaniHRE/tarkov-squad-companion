import React, { useEffect, useState } from 'react';
import { AnimatePresence, LazyMotion, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { ToastProvider } from './components/ToastNotification';
import { Layout } from './components/Layout';
import { normalizeStartupDirectoryState } from './features/startup/directory-checks';
import { Dashboard } from './pages/Dashboard';
import { Settings } from './pages/Settings';
import { Logs } from './pages/Logs';
import { Setup } from './pages/Setup';
import { CheckStartupPaths, GetConfig, GetStatus, GetUpdateStatus } from '../wailsjs/go/main/App';
import appIcon from './assets/images/tarkov-squad-companion-icon.png';
import type { Status } from './types';
import { parseUpdateStatus, type UpdateStatus } from './types/updater';

const loadMotionFeatures = () => import('./motion-features').then(features => features.default);

function settleWithin<T>(promise: Promise<T>, timeoutMs = 1200): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Startup check timed out')), timeoutMs);
    promise.then(
      value => { clearTimeout(timeout); resolve(value); },
      error => { clearTimeout(timeout); reject(error); },
    );
  });
}

function holdStage(startedAt: number, minimumMs: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, Math.max(0, minimumMs - (Date.now() - startedAt))));
}

type StartupStep = {
  id: 'config' | 'screenshots' | 'logs' | 'status' | 'updates';
  label: string;
  state: 'pending' | 'loading' | 'done' | 'issue' | 'missing' | 'not_configured' | 'not_directory' | 'unreadable' | 'unavailable';
  detail?: string;
};

const initialStartupSteps: StartupStep[] = [
  { id: 'config', label: 'Lendo configurações locais', state: 'loading' },
  { id: 'screenshots', label: 'Verificando pasta de capturas', state: 'pending' },
  { id: 'logs', label: 'Verificando pasta de logs', state: 'pending' },
  { id: 'status', label: 'Sincronizando estado da sessão', state: 'pending' },
  { id: 'updates', label: 'Consultando estado do atualizador', state: 'pending' },
];

function StartupScreen({ steps }: { steps: StartupStep[] }) {
  const reduceMotion = useReducedMotion();
  const activeStep = steps.find(step => step.state === 'loading');
  const phaseNumber = activeStep?.id === 'config' ? 1 : activeStep?.id === 'screenshots' || activeStep?.id === 'logs' ? 2 : 3;
  const stageNumber = String(phaseNumber).padStart(2, '0');
  const progress = steps.filter(step => step.state === 'done').length / steps.length;
  const stageCopy: Record<StartupStep['id'], { eyebrow: string; title: string; description: string }> = {
    config: { eyebrow: '01 / LOCAL PROFILE', title: 'Restoring your field setup', description: 'Loading the saved map, session preferences and local settings.' },
    screenshots: { eyebrow: '02 / FILE ACCESS', title: 'Checking capture routes', description: 'Verifying the configured screenshot and log folders are available.' },
    logs: { eyebrow: '02 / FILE ACCESS', title: 'Checking capture routes', description: 'Verifying the configured screenshot and log folders are available.' },
    status: { eyebrow: '03 / SESSION LINK', title: 'Syncing companion state', description: 'Reading the current tracking and update state before the workspace opens.' },
    updates: { eyebrow: '03 / SESSION LINK', title: 'Syncing companion state', description: 'Reading the current tracking and update state before the workspace opens.' },
  };
  const currentCopy = stageCopy[activeStep?.id ?? 'updates'];

  return (
    <m.main
      className="flex h-screen w-screen items-center justify-center overflow-hidden bg-shell-window px-6 py-6 text-shell-text sm:px-10"
      initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.985 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.52, ease: [0.16, 1, 0.3, 1] }}
      role="status"
      aria-live="polite"
      aria-label="Carregando Tarkov Squad Companion"
    >
      <section className="w-full max-w-4xl border border-shell-border bg-shell-rail shadow-2xl shadow-black/25">
        <header className="flex items-center justify-between border-b border-shell-border px-5 py-4 sm:px-7">
          <div className="flex items-center gap-3">
            <m.img src={appIcon} alt="" className="h-10 w-10 rounded-sm object-contain" />
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-shell-muted">Tarkov Squad Companion</p>
              <h1 className="mt-0.5 text-sm font-semibold tracking-wide">FIELD SYSTEMS / STARTUP</h1>
            </div>
          </div>
          <div className="text-right font-mono text-[10px] uppercase tracking-widest text-shell-muted">
            <div>Boot sequence</div>
            <div className="mt-1 text-shell-focus">{stageNumber} / {String(steps.length).padStart(2, '0')}</div>
          </div>
        </header>

        <div className="grid md:grid-cols-[minmax(0,1fr)_280px]">
          <div className="relative min-h-[330px] overflow-hidden border-b border-shell-border bg-shell-window p-5 sm:p-7 md:border-b-0 md:border-r">
            <div className="pointer-events-none absolute inset-0 opacity-[0.13]" aria-hidden="true">
              <svg viewBox="0 0 720 420" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
                <path d="M-20 80C90 20 140 135 255 76S414 35 520 90 650 145 760 68M-20 125C90 65 140 180 255 121S414 80 520 135 650 190 760 113M-20 270C95 205 165 325 280 262S420 230 520 285 650 340 760 260M-20 315C95 250 165 370 280 307S420 275 520 330 650 385 760 305" fill="none" stroke="var(--shell-muted)" strokeWidth="1" />
                <path d="M-20 175C120 90 180 230 315 155S470 140 560 190 680 235 760 175" fill="none" stroke="var(--shell-focus)" strokeWidth="1" />
              </svg>
            </div>

            <div className="relative flex h-full min-h-[280px] flex-col justify-between">
              <div className="relative mx-auto flex h-40 w-40 items-center justify-center sm:h-48 sm:w-48" aria-hidden="true">
                <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full">
                  <circle cx="100" cy="100" r="78" fill="none" stroke="var(--shell-border)" strokeWidth="1" strokeDasharray="2 7" />
                  <circle cx="100" cy="100" r="57" fill="none" stroke="var(--shell-border)" strokeWidth="1" />
                  <path d="M100 16V184M16 100H184" stroke="var(--shell-border)" strokeWidth="1" />
                  <m.path d="M42 132L73 106L98 119L131 69L157 82" fill="none" stroke="var(--shell-focus)" strokeWidth="2" initial={{ pathLength: 0 }} animate={{ pathLength: Math.min(1, progress + 0.2) }} transition={{ duration: reduceMotion ? 0 : 1.05, ease: [0.22, 1, 0.36, 1] }} />
                  <m.path d="M100 28A72 72 0 0 1 172 100" fill="none" stroke="var(--brand-teal)" strokeWidth="2" strokeLinecap="round" style={{ transformOrigin: '100px 100px' }} animate={activeStep && !reduceMotion ? { rotate: 360 } : { rotate: 0 }} transition={activeStep && !reduceMotion ? { duration: 3.8, repeat: Infinity, ease: 'linear' } : { duration: 0.2 }} />
                  <m.circle cx="157" cy="82" r="4" fill="var(--shell-focus)" initial={{ scale: 0.6, opacity: 0.45 }} animate={{ scale: activeStep ? 1.1 : 1, opacity: 1 }} transition={{ duration: reduceMotion ? 0 : 0.3 }} />
                  <circle cx="100" cy="100" r="3" fill="var(--shell-text)" />
                </svg>
                <div className="relative text-center font-mono">
                  <div className="text-3xl font-semibold tracking-tight text-shell-text">{stageNumber}</div>
                  <div className="mt-1 text-[9px] uppercase tracking-[0.18em] text-shell-muted">active stage</div>
                </div>
              </div>

              <AnimatePresence mode="wait" initial={false}>
                <m.div key={activeStep?.id ?? 'ready'} initial={{ opacity: 0, y: reduceMotion ? 0 : 14, filter: 'blur(3px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: reduceMotion ? 0 : -8, filter: 'blur(2px)' }} transition={{ duration: reduceMotion ? 0 : 0.48, ease: [0.22, 1, 0.36, 1] }}>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-shell-focus">{currentCopy.eyebrow}</p>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{currentCopy.title}</h2>
                  <p className="mt-2 max-w-xl text-sm leading-6 text-shell-muted">{currentCopy.description}</p>
                </m.div>
              </AnimatePresence>
            </div>
          </div>

          <aside className="p-5 sm:p-6" aria-label="Startup checks">
            <div className="mb-4 flex items-center justify-between font-mono text-[10px] uppercase tracking-widest text-shell-muted">
              <span>System checks</span><span>{steps.filter(step => step.state === 'done').length} / {steps.length}</span>
            </div>
            <ol className="space-y-2">
              {steps.map((step, index) => {
                const active = step.state === 'loading';
                const finished = step.state === 'done';
                const issueText: Record<string, string> = { issue: 'check unavailable', missing: 'folder missing', not_configured: 'not configured', not_directory: 'not a folder', unreadable: 'read access failed', unavailable: 'unavailable' };
                return (
                  <m.li key={step.id} className={`border-l-2 px-3 py-2 ${active ? 'border-shell-focus bg-shell-panel' : finished ? 'border-brand-teal/70' : 'border-shell-border'}`} initial={{ opacity: 0.55, x: reduceMotion ? 0 : 5 }} animate={{ opacity: active ? 1 : finished ? 0.88 : 0.58, x: 0 }} transition={{ duration: reduceMotion ? 0 : 0.38, ease: [0.22, 1, 0.36, 1] }} aria-current={active ? 'step' : undefined}>
                    <div className="flex items-start gap-2">
                      <span className={`mt-0.5 font-mono text-[10px] ${active ? 'text-shell-focus' : finished ? 'text-brand-teal-light' : 'text-shell-muted'}`}>{finished ? 'OK' : active ? 'RUN' : `0${index + 1}`}</span>
                      <div className="min-w-0">
                        <p className="text-xs font-medium leading-5">{step.label}</p>
                        {step.detail && <p className="mt-0.5 truncate font-mono text-[9px] text-shell-muted" title={step.detail}>{step.detail}</p>}
                        {!active && !finished && !['pending', 'loading'].includes(step.state) && <p className="mt-0.5 text-[9px] uppercase tracking-wide text-shell-muted">{issueText[step.state] ?? 'check unavailable'}</p>}
                      </div>
                    </div>
                  </m.li>
                );
              })}
            </ol>
            <div className="mt-5 border-t border-shell-border pt-3 font-mono text-[9px] uppercase tracking-wider text-shell-muted">
              <span className="text-brand-teal-light">LOCAL</span> · no game process access
            </div>
          </aside>
        </div>

        <footer className="flex items-center justify-between border-t border-shell-border px-5 py-3 font-mono text-[9px] uppercase tracking-widest text-shell-muted sm:px-7">
          <span>{activeStep?.label ?? 'Workspace ready'}</span>
          <span className="text-shell-focus">Preparing workspace</span>
        </footer>
      </section>
    </m.main>
  );
}

function Application({ setupDone, initialStatus, initialError, initialUpdateStatus }: {
  setupDone: boolean;
  initialStatus: Status | null;
  initialError: string | null;
  initialUpdateStatus: UpdateStatus | null;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <m.div
      className="h-full w-full"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.16, ease: 'easeOut' }}
    >
      <AppProvider initialStatus={initialStatus} initialError={initialError} initialUpdateStatus={initialUpdateStatus}>
        <ToastProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/setup" element={<Setup />} />
              <Route path="/" element={<Layout />}>
                <Route index element={setupDone ? <Dashboard /> : <Navigate to="/setup" replace />} />
                <Route path="settings" element={<Settings />} />
                <Route path="logs" element={<Logs />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </AppProvider>
    </m.div>
  );
}

function App() {
  const reduceMotion = useReducedMotion();
  const [steps, setSteps] = useState(initialStartupSteps);
  const [startup, setStartup] = useState<{
    setupDone: boolean;
    status: Status | null;
    error: string | null;
    updateStatus: UpdateStatus | null;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const startedAt = Date.now();
    const phaseDuration = reduceMotion ? 120 : 1100;
    const updateStep = (id: StartupStep['id'], state: StartupStep['state']) => {
      if (active) setSteps(current => current.map(step => step.id === id ? { ...step, state } : step));
    };

    const load = async () => {
      let setupDone = true;
      let configIssue = false;
      try {
        const config = await settleWithin(GetConfig());
        setupDone = config?.setupComplete === true;
      } catch {
        // Preserve the existing fallback: continue to the main app if config cannot be read.
        configIssue = true;
      }
      if (!active) return;
      updateStep('config', configIssue ? 'issue' : 'done');
      await holdStage(startedAt, phaseDuration);
      if (!active) return;
      updateStep('screenshots', 'loading');
      updateStep('logs', 'loading');
      const pathsStartedAt = Date.now();

      let screenshotState: StartupStep['state'] = 'issue';
      let logsState: StartupStep['state'] = 'issue';
      let screenshotPath = '';
      let logsPath = '';
      try {
        const paths = await settleWithin(CheckStartupPaths());
        screenshotState = normalizeStartupDirectoryState(paths.screenshots?.state);
        logsState = normalizeStartupDirectoryState(paths.logs?.state);
        screenshotPath = paths.screenshots?.path ?? '';
        logsPath = paths.logs?.path ?? '';
      } catch {
        screenshotState = 'issue';
        logsState = 'issue';
      }
      updateStep('screenshots', screenshotState);
      updateStep('logs', logsState);
      await holdStage(pathsStartedAt, phaseDuration);
      if (!active) return;
      updateStep('status', 'loading');
      updateStep('updates', 'loading');
      const statusStartedAt = Date.now();

      const [statusResult, updateResult] = await Promise.allSettled([
        settleWithin(GetStatus()),
        settleWithin(GetUpdateStatus()),
      ]);
      if (!active) return;

      const status = statusResult.status === 'fulfilled' ? statusResult.value as Status : null;
      const error = statusResult.status === 'rejected'
        ? statusResult.reason instanceof Error ? statusResult.reason.message : 'Could not load app status'
        : null;
      const updateStatus = updateResult.status === 'fulfilled' ? parseUpdateStatus(updateResult.value) : null;
      updateStep('status', status ? 'done' : 'issue');
      updateStep('updates', updateStatus ? 'done' : 'issue');
      await holdStage(statusStartedAt, phaseDuration);
      if (!active) return;
      updateStep('screenshots', screenshotState);
      updateStep('logs', logsState);
      setSteps(current => current.map(step => step.id === 'screenshots'
        ? { ...step, detail: screenshotPath }
        : step.id === 'logs' ? { ...step, detail: logsPath } : step));
      const minimumVisibleMs = reduceMotion ? 400 : 3420;
      const remainingMs = Math.max(0, minimumVisibleMs - (Date.now() - startedAt));
      if (remainingMs > 0) await new Promise(resolve => setTimeout(resolve, remainingMs));
      if (!active) return;
      setStartup({ setupDone, status, error, updateStatus });
    };

    void load();
    return () => { active = false; };
  }, [reduceMotion]);

  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <AnimatePresence mode="wait" initial={false}>
        {startup === null ? <StartupScreen key="startup" steps={steps} /> : (
          <Application key="application" setupDone={startup.setupDone} initialStatus={startup.status} initialError={startup.error} initialUpdateStatus={startup.updateStatus} />
        )}
      </AnimatePresence>
    </LazyMotion>
  );
}

export default App;
