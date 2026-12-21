import { createClient, type SupportedStorage } from '@supabase/supabase-js';
import { ClearSupabaseSession, LoadSupabaseSession, SaveSupabaseSession } from '../../wailsjs/go/main/App';

const defaultProjectUrl = 'https://vsxqrdmtnzimxnmrnsxk.supabase.co';
// Supabase publishable keys are designed for public client use and rely on RLS.
const defaultPublishableKey = 'sb_publishable_XUqnnxgo7HTqZaNVEd7Znw_M8tWnnow';

const secureWailsStorage: SupportedStorage = {
  async getItem(key) {
    if (key !== 'tarkov-squad-companion-auth') return null;
    const value = await LoadSupabaseSession();
    return value || null;
  },
  async setItem(key, value) {
    if (key !== 'tarkov-squad-companion-auth') throw new Error('Unexpected Supabase storage key');
    await SaveSupabaseSession(value);
  },
  async removeItem(key) {
    if (key !== 'tarkov-squad-companion-auth') throw new Error('Unexpected Supabase storage key');
    await ClearSupabaseSession();
  },
};

let client: ReturnType<typeof createClient> | undefined;

export function getSupabaseClient() {
  if (client) return client;

  const url = import.meta.env.VITE_SUPABASE_URL?.trim() || defaultProjectUrl;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() || defaultPublishableKey;
  if (!key.startsWith('sb_publishable_')) {
    throw new Error('Only a Supabase publishable key is accepted by this client.');
  }

  client = createClient(url, key, {
    auth: {
      storage: secureWailsStorage,
      storageKey: 'tarkov-squad-companion-auth',
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });
  return client;
}
