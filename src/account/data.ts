import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { AppKey } from './backend';

export type Entitlement = {
    app_key: AppKey;
    plan: string;
    status: string;
    current_period_end: string | null;
    cancel_at_period_end: boolean;
};

type CountResult = { count: number | null; error: unknown };
export type AppDataCounts = { owned: number; shared: number };

const countOnly = { count: 'exact', head: true } as const;

async function readCount(query: PromiseLike<CountResult>) {
    const { count, error } = await query;
    if (error || count === null) throw error ?? new Error('Count unavailable');
    return count;
}

async function appCounts(owned: Promise<number>, shared: Promise<number>): Promise<AppDataCounts | null> {
    try {
        const [ownedCount, sharedCount] = await Promise.all([owned, shared]);
        return { owned: ownedCount, shared: sharedCount };
    } catch {
        return null;
    }
}

async function readSharedBudgets(client: SupabaseClient, userId: string) {
    // Legacy databases can contain duplicate share rows. Count the reachable budgets once each.
    const budgetIds = new Set<string>();
    const pageSize = 250;
    for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await client.from('shared').select('budgetID')
            .eq('sharedToID', userId).order('recordID').range(offset, offset + pageSize - 1);
        if (error) throw error;
        for (const share of data) budgetIds.add(share.budgetID);
        if (data.length < pageSize) break;
    }

    const ids = [...budgetIds];
    let shared = 0;
    for (let offset = 0; offset < ids.length; offset += 50) {
        shared += await readCount(client.from('budgets').select('recordID', countOnly)
            .in('recordID', ids.slice(offset, offset + 50)).neq('creatorID', userId));
    }
    return shared;
}

export function readAppDataCounts(client: SupabaseClient, userId: string) {
    const trackerTables = ['task_projects', 'notes', 'tasks'];
    async function trackerCount(operator: 'eq' | 'neq') {
        const counts = await Promise.all(trackerTables.map(table =>
            readCount(client.from(table).select('recordID', countOnly).filter('creatorID', operator, userId))));
        return counts.reduce((total, count) => total + count, 0);
    }

    return {
        simplebudget: appCounts(
            readCount(client.from('budgets').select('recordID', countOnly).eq('creatorID', userId)),
            readSharedBudgets(client, userId),
        ),
        // Tracker and Home SELECT policies restrict results to accessible records.
        simpletracker: appCounts(trackerCount('eq'), trackerCount('neq')),
        simplehome: appCounts(
            readCount(client.from('home_households').select('id', countOnly).eq('owner_id', userId)),
            readCount(client.from('home_households').select('id', countOnly).or(`owner_id.neq.${userId},owner_id.is.null`)),
        ),
    };
}

export function describeAppData(app: AppKey, counts: AppDataCounts | null) {
    if (!counts) return 'Data status unavailable';
    const nouns = {
        simplebudget: ['budget', 'budgets'],
        simpletracker: ['item', 'items'],
        simplehome: ['household', 'households'],
    }[app];
    const format = new Intl.NumberFormat();
    const quantity = (count: number) => `${format.format(count)} ${nouns[count === 1 ? 0 : 1]}`;
    const parts = [];
    if (counts.owned) parts.push(`${quantity(counts.owned)} you own`);
    if (counts.shared) parts.push(`${counts.owned ? format.format(counts.shared) : quantity(counts.shared)} shared with you`);
    return parts.join(' · ') || 'No data yet';
}

export async function readPendingInvites(client: SupabaseClient) {
    const { count, error } = await client.rpc('home_list_incoming_invites', undefined, countOnly);
    // Older backends may still use invite codes and have no in-app invitation endpoint.
    return error ? null : count;
}

export async function readEntitlements(client: SupabaseClient, userId: string) {
    const { data, error } = await client.from('user_entitlements')
        .select('app_key, plan, status, current_period_end, cancel_at_period_end').eq('user_id', userId);
    return error ? null : data as Entitlement[];
}

export async function readProfileName(client: SupabaseClient, user: User) {
    const { data } = await client.from('users').select('fullName').eq('recordID', user.id).maybeSingle();
    const fallback = user.user_metadata.full_name;
    return data?.fullName?.trim() || (typeof fallback === 'string' ? fallback.trim() : '');
}

export function describeEntitlement(entitlement?: Entitlement) {
    if (!entitlement || entitlement.status === 'canceled' || entitlement.status === 'incomplete_expired') {
        return { label: 'Free', date: '', canManage: false };
    }
    const plan = entitlement.plan === 'pro' ? 'Pro' : entitlement.plan;
    const end = entitlement.current_period_end ? new Date(entitlement.current_period_end) : null;
    const formattedDate = end && !Number.isNaN(end.valueOf())
        ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(end) : '';
    const canceling = entitlement.cancel_at_period_end;
    const status = entitlement.status;
    const descriptor = status === 'trialing' ? 'Trial'
        : status === 'active' ? (canceling ? 'Canceling' : 'Active')
        : status === 'past_due' || status === 'unpaid' ? 'Payment due'
        : status === 'incomplete' ? 'Incomplete'
        : status === 'paused' ? 'Paused' : 'Status unavailable';
    const dateLabel = canceling ? 'Ends'
        : status === 'trialing' ? 'Trial ends'
        : status === 'active' ? 'Renews' : 'Current period ends';
    return { label: `${plan} · ${descriptor}`, date: formattedDate ? `${dateLabel} ${formattedDate}` : '', canManage: true };
}

export async function openBilling(client: SupabaseClient, app: AppKey) {
    const { data, error } = await client.functions.invoke('create-billing-portal-session', { body: { appKey: app } });
    if (error) throw error;
    const url = typeof data?.url === 'string' && URL.canParse(data.url) ? new URL(data.url) : null;
    if (url?.origin !== 'https://billing.stripe.com' || url.username || url.password) {
        throw new Error('The billing service returned an invalid link.');
    }
    window.location.assign(url.href);
}

type DataControls =
    | { status: 'available'; ownedSharing: AppKey[]; runningSubscription: boolean }
    | { status: 'unconfigured' }
    | { status: 'unavailable' };

export async function readDataControls(client: SupabaseClient): Promise<DataControls> {
    const { data, error } = await client.rpc('suite_account_controls');
    if (error?.code === 'PGRST202') return { status: 'unconfigured' };
    if (error || !Array.isArray(data?.owned_sharing) || typeof data.running_subscription !== 'boolean') {
        return { status: 'unavailable' };
    }
    return { status: 'available', ownedSharing: data.owned_sharing, runningSubscription: data.running_subscription };
}

export async function deleteData(client: SupabaseClient, target: AppKey | 'account') {
    const { error } = target === 'account'
        ? await client.rpc('suite_delete_account')
        : await client.rpc('suite_delete_app_data', { p_app: target });
    if (error) throw error;
}
