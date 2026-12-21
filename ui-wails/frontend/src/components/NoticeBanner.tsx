import React from 'react';
import {
  ExclamationTriangleIcon,
  InformationCircleIcon,
  XMarkIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline';
import type { notice } from '../../wailsjs/go/models';
import { OpenURL } from '../../wailsjs/go/main/App';

interface NoticeBannerProps {
  notices: notice.Notice[];
  onDismiss: (id: string) => void;
}

const severityStyles = {
  critical: {
    wrapper: 'border-error/40 bg-shell-panel',
    icon: <XCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-error" />,
    pill: 'border-error/40 text-error',
    label: 'Critical',
  },
  warning: {
    wrapper: 'border-shell-focus/50 bg-shell-panel',
    icon: <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0 text-shell-focus" />,
    pill: 'border-shell-focus/50 text-shell-focus',
    label: 'Warning',
  },
  info: {
    wrapper: 'border-shell-border bg-shell-panel',
    icon: <InformationCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-shell-muted" />,
    pill: 'border-shell-border text-shell-muted',
    label: 'Info',
  },
} as const;

function styleFor(severity: string) {
  return severityStyles[severity as keyof typeof severityStyles] ?? severityStyles.info;
}

/**
 * Status notices published by the maintainer via notices/status.json —
 * no release required. The label and icon communicate severity alongside color.
 */
export function NoticeBanner({ notices, onDismiss }: NoticeBannerProps) {
  if (!notices.length) return null;

  return (
    <div className="space-y-3">
      {notices.map((n) => {
        const s = styleFor(n.severity);
        return (
          <div key={n.id} className={`border p-4 ${s.wrapper}`} role={n.severity === 'critical' ? 'alert' : 'status'}>
            <div className="flex items-start gap-3">
              {s.icon}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-sm text-text-primary">{n.title}</span>
                  <span className={`border px-2 py-0.5 text-xs font-semibold ${s.pill}`}>
                    {s.label}
                  </span>
                </div>
                {n.body && (
                  <p className="text-sm text-text-secondary mt-1 whitespace-pre-wrap">{n.body}</p>
                )}
                {n.link && (
                  <a
                    href="#"
                    onClick={(e) => {
                      e.preventDefault();
                      void OpenURL(n.link!);
                    }}
                    className="mt-2 inline-block text-sm text-shell-focus underline decoration-transparent underline-offset-2 transition-colors hover:decoration-current focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-shell-focus"
                  >
                    {n.linkText || 'Learn more'} →
                  </a>
                )}
              </div>
              <button
                onClick={() => onDismiss(n.id)}
                className="min-h-8 min-w-8 text-shell-muted transition-colors hover:bg-shell-hover hover:text-shell-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-shell-focus"
                aria-label={`Dismiss ${n.title} notice`}
              >
                <XMarkIcon aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
