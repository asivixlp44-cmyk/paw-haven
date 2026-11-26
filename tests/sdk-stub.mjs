// A stand-in for Boxity's SDK (window.Legion.SDK) for the browser tests: every call the game makes is written down in
// window.__sdk.calls, rewarded ads are "available" and always "completed" (with the token the QA server accepts), and the test can
// play the portal's part: window.__sdk.event('respawn_request'), .adBreak(true / false), .user({...}).
// Used through lib.mjs open(browser, url, { sdkStub: SDK_STUB }): the page's own <script src=".../legion-sdk.min.js"> gets this.
export const SDK_STUB = `(() => {
    const calls = [], log = (name, ...a) => { calls.push([name, ...a.map((x) => (typeof x === 'function' ? 'fn' : x))]); };
    const st = { calls, userCb: null, eventCb: null, breakStart: null, breakEnd: null, settings: {}, embedded: false, lbOpen: [], screens: [] };
    const fn = (name, ret) => (...a) => { log(name, ...a); return typeof ret === 'function' ? ret(...a) : ret; };
    window.__sdk = st;
    st.event = (e, d) => { if (st.eventCb) st.eventCb(e, d); };
    st.adBreak = (on) => { const f = on ? st.breakStart : st.breakEnd; if (f) f(); };
    st.user = (u) => { st.userNow = u; if (st.userCb) st.userCb(u); };
    st.count = (name) => calls.filter((c) => c[0] === name).length;
    st.last = (name) => { for (let i = calls.length - 1; i >= 0; i--) if (calls[i][0] === name) return calls[i]; return null; };
    window.Legion = { SDK: {
        init: fn('init'),
        environment: () => window.BLOXITY_ENV || null,
        onEnvironmentChanged: fn('onEnvironmentChanged'),
        portal: { isEmbeddedInLegion: () => st.embedded, showMenu: fn('portal.showMenu') },
        game: { registerFeature: fn('game.registerFeature'), loadingStep: fn('game.loadingStep'), loadingEnd: fn('game.loadingEnd'), gameplayStart: fn('game.gameplayStart'), gameplayEnd: fn('game.gameplayEnd'), updateRoom: fn('game.updateRoom'), playerJoined: fn('game.playerJoined'), playerInRoom: fn('game.playerInRoom') },
        ads: {
            onBreakStart: (cb) => { log('ads.onBreakStart'); st.breakStart = cb; }, onBreakEnd: (cb) => { log('ads.onBreakEnd'); st.breakEnd = cb; },
            declareScreens: fn('ads.declareScreens'), screen: (t) => { log('ads.screen', t); st.screens.push(t); return {}; }, hideScreen: () => { log('ads.hideScreen'); st.screens.push('hide'); },
            isAvailable: () => true, showRewarded: async (p) => { log('ads.showRewarded', p); return { status: 'completed', rewardToken: 'qa' }; },
        },
        leaderboard: { define: fn('leaderboard.define'), open: (id) => { log('leaderboard.open', id); st.lbOpen.push(id); return true; } },
        auth: { onUserChanged: (cb) => { log('auth.onUserChanged'); st.userCb = cb; setTimeout(() => cb(st.userNow || null), 0); return () => {}; }, getToken: () => (st.userNow ? 'stub-token' : ''), getGuest: () => ({ username: 'guest', displayName: '' }) },
        avatar: { getEquipped: () => null, getProportions: () => null, getSkinTextureUrl: () => '', onAvatarChanged: fn('avatar.onAvatarChanged'), onProportionsChanged: fn('avatar.onProportionsChanged') },
        settings: { listen: fn('settings.listen'), triggerAll: fn('settings.triggerAll'), set: (o) => { log('settings.set', o); Object.assign(st.settings, o); } },
        player: { onEvent: (cb) => { log('player.onEvent'); st.eventCb = cb; } },
    } };
})();`;
