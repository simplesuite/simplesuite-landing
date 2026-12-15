import { createClient } from '@supabase/supabase-js';

export const appKeys = ['simplebudget', 'simpletracker', 'simplehome'] as const;
export type AppKey = typeof appKeys[number];
export type AppLinks = Partial<Record<AppKey, string>>;

type BackendInput = { url: string; key: string; apps?: AppLinks };
type Backend = BackendInput & { cloud: boolean; apps: AppLinks };
declare global {
    interface Window {
        __SUPABASE_CONFIG__?: BackendInput;
    }
}

const cloudUrl = 'https://psdmjjcvaxejxktqwdcm.supabase.co';
const cloudKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBzZG1qamN2YXhlanhrdHF3ZGNtIiwicm9sZSI6ImFub24iLCJpYXQiOjE2NzAzMzA0ODMsImV4cCI6MTk4NTkwNjQ4M30.7Uqw2v3Ny5FvPBRBbbvtcUxJj_ReNDjRBUn6cWlal_o';
const cloudApps: AppLinks = {
    simplebudget: 'https://budget.simplesuite.dev',
    simpletracker: 'https://tracker.simplesuite.dev',
    simplehome: 'https://home.simplesuite.dev',
};
const storageKey = 'simpleSuite.account.backend';

function webUrl(value: string, label: string, backend = false) {
    let url: URL;
    try { url = new URL(value.trim()); }
    catch { throw new Error(`Enter a valid URL for ${label}.`); }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password
        || (backend && (url.search || url.hash))) {
        throw new Error(`Enter a valid HTTP or HTTPS URL for ${label}.`);
    }
    return url.href.replace(/\/$/, '');
}

function publicKey(value: string) {
    const key = value.trim();
    if (key.startsWith('sb_publishable_') && key.length > 'sb_publishable_'.length) return key;
    try {
        const payload = key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        if (JSON.parse(atob(payload)).role === 'anon') return key;
    } catch { /* The input may not be an anon JWT. */ }
    throw new Error('Enter a Supabase publishable or anon key.');
}

function normalize(input: BackendInput): Backend {
    const url = webUrl(input.url, 'Supabase', true);
    const cloud = url === cloudUrl;
    const apps: AppLinks = cloud ? { ...cloudApps } : {};
    for (const app of appKeys) {
        const link = input.apps?.[app];
        if (link?.trim()) apps[app] = webUrl(link, app);
    }
    return { url, key: publicKey(input.key), apps, cloud };
}

export function readBackend() {
    if (window.__SUPABASE_CONFIG__) return { config: normalize(window.__SUPABASE_CONFIG__), source: 'deployment' } as const;
    const saved = localStorage.getItem(storageKey);
    if (saved) return { config: normalize(JSON.parse(saved)), source: 'custom' } as const;
    return { config: normalize({ url: cloudUrl, key: cloudKey }), source: 'default' } as const;
}

export function saveBackend(input: BackendInput) {
    const { url, key, apps } = normalize(input);
    localStorage.setItem(storageKey, JSON.stringify({ url, key, apps }));
}

export function resetBackend() {
    localStorage.removeItem(storageKey);
}

export function connect(backend: Backend) {
    return createClient(backend.url, backend.key, {
        auth: { storageKey: `simpleSuite.account.session:${backend.url}` },
    });
}
