import type { Session, User } from '@supabase/supabase-js';
import { appKeys, connect, readBackend, resetBackend, saveBackend, type AppKey } from './backend';
import { deleteData, describeAppData, describeEntitlement, openBilling, readAppDataCounts, readDataControls,
    readEntitlements, readPendingInvites, readProfileName } from './data';

function element<T extends HTMLElement>(selector: string) {
    return document.querySelector<T>(selector)!;
}

function text(node: HTMLElement, value: string) {
    node.textContent = value;
    node.hidden = !value;
}

function selectedFormValue(form: HTMLFormElement, field: string) {
    return String(new FormData(form).get(field) ?? '');
}

function message(problem: unknown) {
    return problem instanceof Error ? problem.message : 'Something went wrong. Please try again.';
}

const loading = element('#account-loading');
const notice = element('#account-message');
const error = element('#account-error');
const instance = element('#account-instance');
const signIn = element('#account-auth');
const recovery = element('#account-recovery');
const dashboard = element('#account-dashboard');
const backendSettings = element<HTMLDetailsElement>('#account-backend');
const backendForm = element<HTMLFormElement>('#account-backend-form');

async function run(button: HTMLButtonElement, action: () => Promise<void> | void) {
    if (button.disabled) return;
    text(error, '');
    text(notice, '');
    button.disabled = true;
    try { await action(); }
    catch (problem) { text(error, message(problem)); }
    finally { button.disabled = false; }
}

backendForm.addEventListener('submit', event => {
    event.preventDefault();
    void run(event.submitter as HTMLButtonElement, () => {
        saveBackend({
            url: selectedFormValue(backendForm, 'url'),
            key: selectedFormValue(backendForm, 'key'),
            apps: Object.fromEntries(appKeys.map(app => [app, selectedFormValue(backendForm, app)])),
        });
        window.location.replace(window.location.pathname);
    });
});

element<HTMLButtonElement>('#account-default-backend').addEventListener('click', event => {
    void run(event.currentTarget as HTMLButtonElement, () => {
        resetBackend();
        window.location.replace(window.location.pathname);
    });
});

function start() {
    const { config, source } = readBackend();
    const client = connect(config);
    const accountUrl = new URL(window.location.pathname, window.location.origin);
    const resetUrl = new URL(accountUrl);
    resetUrl.searchParams.set('mode', 'reset');
    let isRecovery = new URLSearchParams(window.location.search).get('mode') === 'reset';
    let loadedFor = '';
    let currentUser: User | null = null;
    instance.textContent = config.cloud ? 'SimpleSuite Cloud' : `Self-hosted · ${new URL(config.url).host}`;

    const customFields = { url: config.url, key: config.key, ...config.apps };
    if (source === 'custom') {
        for (const [field, value] of Object.entries(customFields)) {
            if (value) (backendForm.elements.namedItem(field) as HTMLInputElement).value = value;
        }
    }

    const invitations = element('#account-invitations');
    const invitationCount = element('#account-invitation-count');
    const invitationLink = element<HTMLAnchorElement>('#account-invitation-link');
    if (config.apps.simplehome) {
        invitationLink.href = config.apps.simplehome;
        invitationLink.hidden = false;
    }

    const cards = appKeys.map(app => {
        const card = element(`[data-app="${app}"]`);
        const link = card.querySelector<HTMLAnchorElement>('[data-app-link]')!;
        const missingLink = card.querySelector<HTMLElement>('[data-missing-link]')!;
        const billing = card.querySelector<HTMLButtonElement>('[data-billing]')!;
        const exportLink = card.querySelector<HTMLAnchorElement>('[data-export]')!;
        const deletionRow = element(`[data-app-deletion="${app}"]`);
        const deleteButton = deletionRow.querySelector<HTMLButtonElement>('[data-delete-app]')!;
        const deleteBlocker = deletionRow.querySelector<HTMLElement>('[data-delete-blocker]')!;
        const name = deletionRow.dataset.appName!;
        deleteButton.setAttribute('aria-label', `Delete data in ${name}`);
        deleteButton.addEventListener('click', () => openDeletion(app, name));
        const appUrl = config.apps[app];
        link.hidden = !appUrl;
        missingLink.hidden = !link.hidden;
        if (appUrl) {
            link.href = appUrl;
            const settings = new URL(appUrl);
            settings.pathname = settings.pathname.replace(/\/$/, '') + '/settings';
            settings.search = '';
            settings.hash = '';
            exportLink.href = settings.href;
        }
        billing.addEventListener('click', () => {
            if (config.cloud && currentUser) void run(billing, () => openBilling(client, app));
        });
        return {
            app, billing, exportLink, deleteButton, deleteBlocker,
            presence: card.querySelector<HTMLElement>('[data-presence]')!,
            plan: card.querySelector<HTMLElement>('[data-plan]')!,
            planDate: card.querySelector<HTMLElement>('[data-plan-date]')!,
        };
    });

    const profileName = element('#account-name');
    const profileEmail = element('#account-email');
    const emailVerification = element('#account-email-verification');
    const pendingEmail = element('#account-email-pending');
    const changeEmail = element<HTMLButtonElement>('#account-change-email');
    const emailForm = element<HTMLFormElement>('#account-email-change');
    const profileResend = element<HTMLButtonElement>('#account-profile-resend');
    const signInResend = element<HTMLButtonElement>('#account-sign-in-resend');
    const profileReset = element<HTMLButtonElement>('#account-profile-reset');
    const signInForm = element<HTMLFormElement>('#account-sign-in');
    const signInEmail = signInForm.elements.namedItem('email') as HTMLInputElement;
    let verificationEmail = '';
    let invitationRequest = 0;
    let dashboardRequest = 0;
    let controlsRequest = 0;
    let deletionTarget: AppKey | 'account' = 'account';
    const dataControls = element('#account-data-controls');
    const accountDelete = element<HTMLButtonElement>('#account-delete');
    const accountDeleteBlocker = element('#account-delete-blocker');
    const dataControlsStatus = element('#account-data-controls-status');
    const deleteOptions = element('#account-delete-options');
    const retryControls = element<HTMLButtonElement>('#account-retry-controls');
    retryControls.addEventListener('click', async () => {
        retryControls.disabled = true;
        try { await refreshDataControls(); }
        finally { retryControls.disabled = false; }
    });
    const deleteDialog = element<HTMLDialogElement>('#account-delete-dialog');
    const deleteForm = element<HTMLFormElement>('#account-delete-form');
    const deleteError = element('#account-delete-error');
    const deleteCancel = element<HTMLButtonElement>('#account-delete-cancel');
    const deleteSubmit = element<HTMLButtonElement>('#account-delete-submit');

    function openDeletion(target: AppKey | 'account', name = '') {
        deletionTarget = target;
        deleteForm.reset();
        text(deleteError, '');
        const entireAccount = target === 'account';
        text(element('#account-delete-heading'), entireAccount ? 'Delete your SimpleSuite account?' : `Delete your ${name} data?`);
        const outcome = entireAccount
            ? 'This permanently deletes your account and its app data and removes your access to shared data.'
            : `This permanently deletes your ${name} data and removes your access to data shared with you. Your account and subscriptions stay active.`;
        const sharedBudget = entireAccount || target === 'simplebudget'
            ? ' Transactions you entered in other people’s budgets stay in those budgets with your name removed.' : '';
        text(element('#account-delete-description'),
            `${outcome}${sharedBudget} This does not clear data on other backends or on offline devices.`);
        deleteSubmit.textContent = entireAccount ? 'Permanently delete account' : 'Permanently delete app data';
        deleteDialog.showModal();
    }

    accountDelete.addEventListener('click', () => openDeletion('account'));
    deleteCancel.addEventListener('click', () => deleteDialog.close());
    deleteDialog.addEventListener('cancel', event => {
        if (deleteSubmit.disabled) event.preventDefault();
    });
    deleteDialog.addEventListener('close', () => deleteForm.reset());

    deleteForm.addEventListener('submit', async event => {
        event.preventDefault();
        const user = currentUser;
        if (!user?.email || deleteSubmit.disabled) return;
        const target = deletionTarget;
        deleteSubmit.disabled = true;
        deleteCancel.disabled = true;
        text(deleteError, '');
        try {
            const { data, error: failure } = await client.auth.signInWithPassword({
                email: user.email, password: selectedFormValue(deleteForm, 'password'),
            });
            deleteForm.reset();
            if (failure) throw failure;
            if (data.user.id !== user.id) throw new Error('Sign in again before deleting data.');
            await deleteData(client, target);
            deleteDialog.close();
            text(error, '');
            if (target === 'account') {
                render(null);
                text(notice, 'Your SimpleSuite account has been deleted from this backend.');
                void client.auth.signOut({ scope: 'local' });
            } else {
                loadDashboard(data.user);
                text(notice, 'Your app data has been deleted from this backend. Sign in again on your other devices before saving new changes.');
            }
        } catch (problem) {
            const domainError = problem && typeof problem === 'object' && 'code' in problem && 'message' in problem
                && (problem.code === '23514' || problem.code === '42501')
                && typeof problem.message === 'string' ? problem.message : message(problem);
            text(deleteError, domainError);
            void refreshDataControls();
        } finally {
            deleteSubmit.disabled = false;
            deleteCancel.disabled = false;
        }
    });

    async function refreshDataControls() {
        const userId = currentUser?.id;
        const request = ++controlsRequest;
        if (!userId || isRecovery) return;
        const controls = await readDataControls(client);
        if (request !== controlsRequest || currentUser?.id !== userId) return;
        const available = controls.status === 'available';
        const sharing = available ? controls.ownedSharing : [];
        for (const card of cards) {
            const blocked = sharing.includes(card.app);
            card.deleteButton.hidden = !available || blocked || !currentUser.email;
            card.deleteBlocker.hidden = !blocked;
        }
        dataControls.hidden = false;
        deleteOptions.hidden = !available || !currentUser.email;
        retryControls.hidden = controls.status !== 'unavailable';
        text(dataControlsStatus, controls.status === 'unconfigured'
            ? 'App and account deletion is not set up on this backend.'
            : controls.status === 'unavailable' ? 'Couldn’t check deletion options for this backend.'
                : !currentUser.email ? 'Sign in with an email and password to use deletion controls.' : '');
        const blockers = [];
        if (sharing.length) blockers.push('Resolve sharing for the resources you own before deleting your account.');
        if (available && controls.runningSubscription) blockers.push('Wait until your subscriptions have ended before deleting your account.');
        text(accountDeleteBlocker, blockers.join(' '));
        accountDelete.hidden = !available || !currentUser.email || blockers.length > 0;
    }

    async function sendVerification(email: string) {
        const { error: failure } = await client.auth.resend({
            type: 'signup', email, options: { emailRedirectTo: accountUrl.href },
        });
        if (failure) throw failure;
        text(notice, 'Check your inbox for a verification email.');
    }

    signInEmail.addEventListener('input', () => {
        verificationEmail = '';
        signInResend.hidden = true;
    });

    signInResend.addEventListener('click', () => {
        if (verificationEmail) void run(signInResend, () => sendVerification(verificationEmail));
    });

    profileResend.addEventListener('click', () => {
        const email = currentUser?.email;
        if (email) void run(profileResend, () => sendVerification(email));
    });

    function closeEmailForm(restoreFocus = false) {
        emailForm.reset();
        emailForm.hidden = true;
        changeEmail.setAttribute('aria-expanded', 'false');
        if (restoreFocus) changeEmail.focus();
    }

    changeEmail.addEventListener('click', () => {
        if (!emailForm.hidden) {
            closeEmailForm();
            return;
        }
        emailForm.hidden = false;
        changeEmail.setAttribute('aria-expanded', 'true');
        emailForm.querySelector('input')?.focus();
    });

    element<HTMLButtonElement>('#account-email-cancel').addEventListener('click', () => closeEmailForm(true));

    emailForm.addEventListener('submit', event => {
        event.preventDefault();
        void run(event.submitter as HTMLButtonElement, async () => {
            const user = currentUser;
            if (!user?.email) return;
            const email = selectedFormValue(emailForm, 'email').trim();
            if (email.toLowerCase() === user.email.toLowerCase()) {
                throw new Error('Enter a different email address.');
            }

            const { data, error: failure } = await client.auth.updateUser({ email }, { emailRedirectTo: accountUrl.href });
            if (failure) throw failure;
            if (currentUser?.id !== user.id) return;
            currentUser = data.user;
            showProfileEmail(data.user);
            closeEmailForm(true);
            text(notice, data.user.email?.toLowerCase() === email.toLowerCase()
                ? 'Your email address has been updated.'
                : 'Follow the confirmation instructions sent by email to complete the change.');
        });
    });

    async function sendReset(email: string) {
        const { error: failure } = await client.auth.resetPasswordForEmail(email, { redirectTo: resetUrl.href });
        if (failure) throw failure;
        text(notice, 'If an account exists for that address, you’ll receive a password reset email.');
    }

    signInForm.addEventListener('submit', event => {
        event.preventDefault();
        void run(event.submitter as HTMLButtonElement, async () => {
            const email = signInEmail.value.trim();
            verificationEmail = '';
            signInResend.hidden = true;
            const { error: failure } = await client.auth.signInWithPassword({
                email, password: selectedFormValue(signInForm, 'password'),
            });
            if (failure?.code === 'email_not_confirmed' && signInEmail.value.trim() === email) {
                verificationEmail = email;
                signInResend.hidden = false;
            }
            if (failure) throw failure;
            signInForm.reset();
        });
    });

    element<HTMLButtonElement>('#account-forgot').addEventListener('click', event => {
        if (signInEmail.reportValidity()) {
            void run(event.currentTarget as HTMLButtonElement, () => sendReset(signInEmail.value.trim()));
        }
    });

    profileReset.addEventListener('click', () => {
        const email = currentUser?.email;
        if (email) void run(profileReset, () => sendReset(email));
    });

    element<HTMLButtonElement>('#account-sign-out').addEventListener('click', event => {
        void run(event.currentTarget as HTMLButtonElement, async () => {
            const { error: failure } = await client.auth.signOut({ scope: 'local' });
            if (failure) throw failure;
        });
    });

    const passwordForm = element<HTMLFormElement>('#account-password');
    passwordForm.addEventListener('submit', event => {
        event.preventDefault();
        void run(event.submitter as HTMLButtonElement, async () => {
            const { data, error: failure } = await client.auth.updateUser({ password: selectedFormValue(passwordForm, 'password') });
            if (failure) throw failure;
            passwordForm.reset();
            isRecovery = false;
            history.replaceState(null, '', resetUrl.pathname);
            render(data.user);
            text(notice, 'Your password has been updated.');
        });
    });

    function showProfileEmail(user: User) {
        text(profileEmail, user.email ?? '');
        text(emailVerification, user.email ? (user.email_confirmed_at ? 'Email verified' : 'Email not verified') : '');
        profileResend.hidden = !user.email || !!user.email_confirmed_at;
        profileReset.hidden = !user.email;
        changeEmail.hidden = !user.email;
        text(pendingEmail, user.new_email && user.new_email !== user.email ? `Pending email change to ${user.new_email}` : '');
    }

    async function refreshInvitations() {
        const userId = currentUser?.id;
        const request = ++invitationRequest;
        if (!userId || isRecovery) return;
        const count = await readPendingInvites(client);
        if (request !== invitationRequest || currentUser?.id !== userId) return;
        invitations.hidden = !count;
        text(invitationCount, count ? (count === 1 ? '1 pending invitation' : `${count.toLocaleString()} pending invitations`) : '');
    }

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && currentUser && !isRecovery) {
            void refreshInvitations();
            void refreshDataControls();
            void client.auth.getUser().then(({ data }) => {
                if (data.user && currentUser?.id === data.user.id) {
                    currentUser = data.user;
                    showProfileEmail(data.user);
                }
            });
        }
    });

    function loadDashboard(user: User) {
        const userId = user.id;
        loadedFor = userId;
        const request = ++dashboardRequest;
        function stillCurrent() { return request === dashboardRequest && loadedFor === userId && currentUser?.id === userId; }

        text(profileName, '');
        invitations.hidden = true;
        dataControls.hidden = true;
        void refreshInvitations();
        void refreshDataControls();
        void readProfileName(client, user).then(name => {
            if (stillCurrent()) text(profileName, name);
        }).catch(() => { /* The email remains visible if the profile is unavailable. */ });

        const counts = readAppDataCounts(client, userId);
        for (const card of cards) {
            text(card.presence, 'Checking…');
            text(card.plan, config.cloud ? 'Checking…' : 'Self-hosted');
            text(card.planDate, '');
            card.billing.hidden = true;
            card.exportLink.hidden = true;
            card.deleteButton.hidden = true;
            card.deleteBlocker.hidden = true;
            void counts[card.app].then(result => {
                if (!stillCurrent()) return;
                text(card.presence, describeAppData(card.app, result));
                card.exportLink.hidden = !result || !(result.owned || result.shared) || !card.exportLink.hasAttribute('href');
            });
        }

        if (config.cloud) {
            void readEntitlements(client, userId).then(entitlements => {
                if (!stillCurrent()) return;
                for (const card of cards) {
                    if (!entitlements) {
                        text(card.plan, 'Plan unavailable');
                        continue;
                    }
                    const details = describeEntitlement(entitlements.find(item => item.app_key === card.app));
                    text(card.plan, details.label);
                    text(card.planDate, details.date);
                    card.billing.hidden = !details.canManage;
                }
            });
        }
    }

    function render(user: User | null) {
        if (currentUser?.id !== user?.id) closeEmailForm();
        currentUser = user;
        loading.hidden = true;
        signIn.hidden = !!user;
        backendSettings.hidden = !!user || source === 'deployment';
        recovery.hidden = !user || !isRecovery;
        dashboard.hidden = !user || isRecovery;
        if (!user) {
            loadedFor = '';
            invitationRequest++;
            controlsRequest++;
        } else if (!isRecovery) {
            showProfileEmail(user);
            if (user.id !== loadedFor) loadDashboard(user);
        }
    }

    function onSession(event: string, session: Session | null) {
        if (event === 'PASSWORD_RECOVERY') isRecovery = true;
        // Supabase holds its auth lock during callbacks. Fetch account data after it releases the lock.
        setTimeout(() => {
            const user = session?.user ?? null;
            if (event === 'INITIAL_SESSION' && !user && isRecovery) {
                isRecovery = false;
                history.replaceState(null, '', resetUrl.pathname);
                text(error, 'This password reset link is unavailable. Request a new email to try again.');
            }
            render(user);
        }, 0);
    }

    client.auth.onAuthStateChange(onSession);
}

try { start(); }
catch (problem) {
    loading.hidden = true;
    backendSettings.hidden = !!window.__SUPABASE_CONFIG__;
    backendSettings.open = !backendSettings.hidden;
    text(error, message(problem));
}
