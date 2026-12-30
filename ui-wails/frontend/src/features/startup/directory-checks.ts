export type StartupDirectoryState =
  | 'done'
  | 'issue'
  | 'missing'
  | 'not_configured'
  | 'not_directory'
  | 'unreadable'
  | 'unavailable';

export function normalizeStartupDirectoryState(state: unknown): StartupDirectoryState {
  switch (state) {
    case 'ready':
      return 'done';
    case 'missing':
    case 'not_configured':
    case 'not_directory':
    case 'unreadable':
    case 'unavailable':
      return state;
    default:
      return 'issue';
  }
}
