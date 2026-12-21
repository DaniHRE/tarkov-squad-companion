import React, { Fragment } from 'react';
import { Menu, Transition } from '@headlessui/react';
import { useNavigate } from 'react-router-dom';
import {
  WindowMinimise,
  WindowToggleMaximise,
  Quit,
} from '../../wailsjs/runtime/runtime';
import {
  ChevronDownIcon,
  MinusIcon,
  Square2StackIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';

const menuItemClass = ({ active }: { active: boolean }) =>
  `flex w-full items-center rounded-sm px-3 py-2 text-left text-sm ${
    active ? 'bg-shell-hover text-shell-text' : 'text-shell-muted'
  }`;

type TitleBarProps = {
  onOpenMap?: () => void | Promise<void>;
};

export const TitleBar: React.FC<TitleBarProps> = ({ onOpenMap }) => {
  const navigate = useNavigate();

  return (
    <header className="title-bar relative z-30 flex h-11 shrink-0 items-center border-b border-shell-border bg-shell-topbar text-shell-text select-none">
      <nav aria-label="Application menu" className="flex h-full items-center gap-1 pl-3">
        <Menu as="div" className="relative h-full">
          <Menu.Button className="title-menu-trigger flex h-full items-center gap-1.5 px-3 text-sm font-semibold text-shell-text hover:bg-shell-hover">
            Navigate <ChevronDownIcon aria-hidden="true" className="h-3.5 w-3.5 text-shell-muted" />
          </Menu.Button>
          <Transition
            as={Fragment}
            enter="transition duration-100 ease-out"
            enterFrom="opacity-0 translate-y-1"
            enterTo="opacity-100 translate-y-0"
            leave="transition duration-75 ease-in"
            leaveFrom="opacity-100 translate-y-0"
            leaveTo="opacity-0 translate-y-1"
          >
            <Menu.Items className="title-menu-panel absolute left-0 top-full mt-1 w-48 rounded-sm border border-shell-border bg-shell-panel p-1 shadow-xl focus:outline-none">
              <Menu.Item>{({ active }) => <button className={menuItemClass({ active })} onClick={() => navigate('/')}>Dashboard</button>}</Menu.Item>
              <Menu.Item>{({ active }) => <button className={menuItemClass({ active })} onClick={() => navigate('/party')}>Party</button>}</Menu.Item>
              <Menu.Item>{({ active }) => <button className={menuItemClass({ active })} onClick={() => navigate('/settings')}>Settings</button>}</Menu.Item>
              <Menu.Item>{({ active }) => <button className={menuItemClass({ active })} onClick={() => navigate('/logs')}>Logs</button>}</Menu.Item>
              <Menu.Item>{({ active }) => <button className={menuItemClass({ active })} onClick={() => navigate('/setup')}>Setup</button>}</Menu.Item>
            </Menu.Items>
          </Transition>
        </Menu>

        <Menu as="div" className="relative h-full">
          <Menu.Button className="title-menu-trigger flex h-full items-center gap-1.5 px-3 text-sm font-semibold text-shell-text hover:bg-shell-hover">
            Tools <ChevronDownIcon aria-hidden="true" className="h-3.5 w-3.5 text-shell-muted" />
          </Menu.Button>
          <Transition
            as={Fragment}
            enter="transition duration-100 ease-out"
            enterFrom="opacity-0 translate-y-1"
            enterTo="opacity-100 translate-y-0"
            leave="transition duration-75 ease-in"
            leaveFrom="opacity-100 translate-y-0"
            leaveTo="opacity-0 translate-y-1"
          >
            <Menu.Items className="title-menu-panel absolute left-0 top-full mt-1 w-48 rounded-sm border border-shell-border bg-shell-panel p-1 shadow-xl focus:outline-none">
              {onOpenMap && (
                <Menu.Item>
                  {({ active }) => <button className={menuItemClass({ active })} onClick={() => { void onOpenMap(); }}>Open shared map</button>}
                </Menu.Item>
              )}
              <Menu.Item>{({ active }) => <button className={menuItemClass({ active })} onClick={Quit}>Quit Tarkov Squad Companion</button>}</Menu.Item>
            </Menu.Items>
          </Transition>
        </Menu>
      </nav>

      <div
        aria-hidden="true"
        className="title-bar-drag h-full min-w-8 flex-1"
        style={{ '--wails-draggable': 'drag' } as React.CSSProperties}
        data-wails-drag
      />

      <div className="title-window-controls flex h-full shrink-0" role="group" aria-label="Window controls">
        <button onClick={WindowMinimise} className="title-window-button group" aria-label="Minimize window">
          <MinusIcon aria-hidden="true" className="h-4 w-4" />
        </button>
        <button onClick={WindowToggleMaximise} className="title-window-button group" aria-label="Maximize or restore window">
          <Square2StackIcon aria-hidden="true" className="h-4 w-4" />
        </button>
        <button onClick={Quit} className="title-window-button title-window-close group" aria-label="Close application">
          <XMarkIcon aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
};

TitleBar.displayName = 'TitleBar';
