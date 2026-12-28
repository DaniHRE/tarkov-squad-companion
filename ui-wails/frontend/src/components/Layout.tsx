import React, { useState, useEffect } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  HomeIcon,
  Cog6ToothIcon,
  DocumentTextIcon,
} from '@heroicons/react/24/outline';
import { useApp } from '../context/AppContext';
import { cn } from '../utils';
import { StatusIndicator } from './ui';
import { TitleBar } from './TitleBar';
import SquadCompanionLogo from '../assets/images/tarkov-squad-companion-icon.png';
import { GetVersion, OpenMapWindow, ToggleMapWindow } from '../../wailsjs/go/main/App';
import { Badge } from './ui';
import { shouldToggleMapOnKeyDown } from '../utils/map-hotkey.js';

const navigation = [
  { name: 'Dashboard', href: '/', icon: HomeIcon },
  { name: 'Settings', href: '/settings', icon: Cog6ToothIcon },
  { name: 'Logs', href: '/logs', icon: DocumentTextIcon },
];

export function Layout() {
  const { status } = useApp();
  const [version, setVersion] = useState('');
  const channel = /-beta(?:\.|$)/.test(version.split('+')[0]) ? 'beta' : 'stable';

  useEffect(() => {
    GetVersion().then(v => setVersion(v)).catch(() => setVersion(''));
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!shouldToggleMapOnKeyDown(event)) return;
      event.preventDefault();
      ToggleMapWindow().catch(error => console.error('Failed to toggle the map window:', error));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleOpenMap = async () => {
    try {
      await OpenMapWindow();
    } catch (error) {
      console.error('Failed to open the map:', error);
    }
  };

  return (
    <div className="flex flex-col h-full bg-shell-window relative overflow-hidden">
      {/* Title Bar */}
      <TitleBar onOpenMap={handleOpenMap} />

      {/* Main Layout: Sidebar + Content */}
      <div className="flex flex-1 overflow-hidden relative z-10">
        {/* Sidebar */}
        <div className="flex flex-col h-full w-64 shrink-0 relative z-10 bg-shell-rail border-r border-shell-border overflow-hidden">
        {/* Content */}
        <div className="relative flex flex-col h-full">
          {/* Logo/Title */}
          <div className="flex items-center gap-3 h-16 px-5 border-b border-shell-border">
            <img src={SquadCompanionLogo} alt="" aria-hidden="true" className="w-9 h-9 flex-shrink-0" />
            <div className="flex flex-col">
              <h1 className="text-sm font-semibold text-shell-text leading-tight">Tarkov Squad Companion</h1>
              <span className="text-xs text-shell-muted leading-tight">Solo map session</span>
            </div>
          </div>

          {/* Navigation */}
          <nav className="flex-1 px-4 py-6 space-y-2">
            {navigation.map((item) => (
              <NavLink
                key={item.name}
                to={item.href}
                end={item.href === '/'}
                className={({ isActive }) =>
                  cn(
                    'group flex items-center px-4 py-2.5 text-sm font-medium rounded-sm',
                    'transition-colors duration-150 relative overflow-hidden',
                    isActive
                      ? 'bg-shell-hover text-shell-text'
                      : 'text-shell-muted hover:bg-shell-hover hover:text-shell-text'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <div aria-hidden="true" className="absolute inset-y-1 left-0 w-0.5 bg-shell-focus" />
                    )}

                    <item.icon
                      className={cn(
                        'w-5 h-5 mr-3 relative z-10 transition-colors duration-150',
                        isActive
                          ? 'text-shell-focus'
                          : 'text-shell-muted group-hover:text-shell-text'
                      )}
                    />

                    <span className="relative z-10">{item.name}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          {/* Status indicator */}
          <div className="px-4 py-4 border-t border-shell-border">
            <div className="bg-shell-panel border border-shell-border p-3">
              <StatusIndicator
                status={status?.connected ? 'success' : 'offline'}
                label={status?.connected ? 'Connected' : 'Disconnected'}
                size="md"
                pulse={status?.connected}
                glow={status?.connected}
              />
            </div>
          </div>

          {/* Version */}
          <div className="px-5 py-3 text-xs text-shell-muted border-t border-shell-border">
            <div className="flex items-center justify-between">
              <span>Version</span>
              <span className="flex items-center gap-1.5">
                <span className="font-mono text-shell-text">{version === '0.0.0-dev' ? 'DEV' : `v${version || '...'}`}</span>
                <Badge variant={channel === 'beta' ? 'warning' : 'success'} className="!text-[8px] !leading-none !px-1.5 !py-1 !rounded-md !font-semibold tracking-wide">
                  {channel === 'beta' ? 'BETA' : 'STABLE'}
                </Badge>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 overflow-auto relative z-10 custom-scrollbar bg-shell-window">
        <Outlet />
      </div>
    </div>

    </div>
  );
}
