/* KBO GM Simulator v1.0 - App Controller, Event Handlers & Boot */
(function (root) {
    const C = root.BGM.C;
    const U = root.BGM.U;
    const S = root.BGM.State;
    const E = root.BGM.Engine;
    const UI = root.BGM.UI;
    const Net = root.BGM.Net;

    const $ = id => document.getElementById(id);

    // ─── Navigation & Filters ───────────────────────────────────
    function switchTab(tabId) {
        S.currentTab = tabId;
        document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
        document.querySelectorAll('nav .nav-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tab === tabId);
        });
        const target = $(tabId);
        if (target) target.classList.add('active');
        if (tabId === 'war') UI.renderWarRankings();
        if (tabId === 'history') UI.renderHistory();
        if (tabId === 'myTrade') UI.renderMyTradeBlock();
    }

    function filterRoster(filter, btnEl) {
        S.currentPosFilter = filter;
        document.querySelectorAll('.pos-filter').forEach(b => b.classList.remove('active'));
        if (btnEl) btnEl.classList.add('active');
        UI.renderRoster();
    }

    function onRosterSearch(val) {
        S.rosterSearchQuery = val;
        UI.renderRoster();
    }

    function toggleRosterSort(field) {
        if (S.rosterSortField === field) {
            S.rosterSortOrder = S.rosterSortOrder === 'desc' ? 'asc' : 'desc';
        } else {
            S.rosterSortField = field;
            S.rosterSortOrder = 'desc';
        }
        UI.renderRoster();
    }

    function switchMarket(type, btnEl) {
        S.currentMarketType = type;
        document.querySelectorAll('.market-btn').forEach(b => b.classList.remove('active'));
        if (btnEl) btnEl.classList.add('active');
        UI.renderMarket();
    }

    function filterMyTradeRoster(pos, btnEl) {
        S.myTradePosFilter = pos;
        document.querySelectorAll('.mytrade-filter').forEach(b => b.classList.remove('active'));
        if (btnEl) btnEl.classList.add('active');
        UI.renderMyTradeBlock();
    }

    function setWarFilter(pos, btnEl) {
        S.warViewPos = pos;
        document.querySelectorAll('.war-pos-btn').forEach(b => b.classList.remove('active'));
        if (btnEl) btnEl.classList.add('active');
        UI.renderWarRankings();
    }

    function setWarMetric(metric, btnEl) {
        S.warViewMetric = metric;
        document.querySelectorAll('.war-metric-btn').forEach(b => b.classList.remove('active'));
        if (btnEl) btnEl.classList.add('active');
        UI.renderWarRankings();
    }

    function setWarTeamFilter(team) {
        S.warViewTeam = team;
        UI.renderWarRankings();
    }

    function setWarSearch(val) {
        S.warViewSearch = val;
        UI.renderWarRankings();
    }

    function setWarLimit(val) {
        S.warViewLimit = Number(val) || 30;
        UI.renderWarRankings();
    }

    function switchHistorySubTab(subTab) {
        S.historySubTab = subTab;
        UI.renderHistory();
    }

    // ─── Roster Actions ─────────────────────────────────────────
    function syncRosterAfterEdit() {
        if (S.isHost) Net.broadcastGameState();
        else Net.sendToHost({ type: 'ACTION_ROSTER_UPDATE', teamName: S.myTeamName, roster: E.getMyRoster() });
        UI.updateUI();
    }

    function toggleTier(id) {
        const roster = E.getMyRoster();
        const p = roster.find(x => x.id === id);
        if (!p) return;
        if (p.tier === 1) {
            if (p.current >= 8 && !p.isForeign) {
                if (!confirm(`${p.name} 선수는 주전급(${U.valToGrade(p.current)})입니다. 정말 2군으로 말소하시겠습니까?`)) return;
            }
            p.tier = 2;
        } else {
            if (roster.filter(x => x.tier === 1).length >= 28) {
                UI.toast('1군 엔트리는 최대 28명까지 등록할 수 있습니다.', 'warn');
                return;
            }
            p.tier = 1;
        }
        syncRosterAfterEdit();
    }

    function toggleLockTier2(id) {
        const p = E.getMyRoster().find(x => x.id === id);
        if (!p) return;
        p.isLockedToTier2 = !p.isLockedToTier2;
        syncRosterAfterEdit();
    }

    function toggleTradeProtection(id) {
        const p = E.getMyRoster().find(x => x.id === id);
        if (!p) return;
        p.isUntradeable = !p.isUntradeable;
        syncRosterAfterEdit();
    }

    function releaseForeignPlayer(id) {
        const roster = E.getMyRoster();
        const idx = roster.findIndex(x => x.id === id);
        if (idx === -1) return;
        const p = roster[idx];
        if (!confirm(`${p.name} 선수를 방출하시겠습니까?\n올해 연봉 ${p.salary}억이 데드캡으로 처리됩니다.`)) return;
        roster.splice(idx, 1);
        S.teamDeadCapMap[S.myTeamName] = (S.teamDeadCapMap[S.myTeamName] || 0) + p.salary;
        p.tier = 2;
        S.marketPool.foreign.push(p);
        E.logMsg(`👋 <b>[용병 방출]</b> ${S.myTeamName} ${p.name} (데드캡 +${p.salary}억)`);
        syncRosterAfterEdit();
    }

    function autoAssignFirstTier() {
        E.autoAssignFirstTierForTeam(S.myTeamName);
        UI.toast('실효 기량(능력+노련함) 기준으로 1군 28명을 최적화했습니다!', 'success');
        syncRosterAfterEdit();
    }

    function renamePlayer(id) {
        const found = E.findPlayerById(id);
        if (!found || found.team !== S.myTeamName) return;
        const newName = prompt('새 선수 이름을 입력하세요:', found.player.name);
        if (!newName || !newName.trim()) return;
        found.player.name = newName.trim().slice(0, 16);
        syncRosterAfterEdit();
        UI.openPlayerBioModal(id);
    }

    // ─── Market / Trade / Offseason Actions ─────────────────────
    function signMarketPlayer(id) {
        if (S.isHost) E.processMarketSign(S.myTeamName, S.currentMarketType, id);
        else Net.sendToHost({ type: 'ACTION_MARKET_SIGN', teamName: S.myTeamName, marketType: S.currentMarketType, playerId: id });
    }

    function passMarket() {
        if (S.isHost) E.processMarketPass(S.myTeamName, S.currentMarketType);
        else Net.sendToHost({ type: 'ACTION_MARKET_PASS', teamName: S.myTeamName, marketType: S.currentMarketType });
    }

    function acceptTrade(tradeId) {
        if (S.isHost) E.processTradeAccept(S.myTeamName, tradeId);
        else Net.sendToHost({ type: 'ACTION_TRADE_ACCEPT', teamName: S.myTeamName, tradeId });
    }

    function declineTrade(tradeId) {
        if (S.isHost) E.processTradeDecline(S.myTeamName, tradeId);
        else Net.sendToHost({ type: 'ACTION_TRADE_DECLINE', teamName: S.myTeamName, tradeId });
    }

    function selectMyTradePlayer(id) {
        S.selectedMyTradePlayerId = id;
        S.currentTradeBlockOffers = E.generateTradeBlockOffers(id);
        UI.renderMyTradeBlock();
    }

    function acceptTradeBlockOffer(idx) {
        const offer = S.currentTradeBlockOffers[idx];
        if (!offer || !S.selectedMyTradePlayerId) return;
        const ids = offer.players.map(p => p.id);
        if (S.isHost) E.applyDirectTrade(S.myTeamName, S.selectedMyTradePlayerId, offer.team, ids);
        else Net.sendToHost({ type: 'ACTION_DIRECT_TRADE', teamName: S.myTeamName, myPlayerId: S.selectedMyTradePlayerId, targetTeam: offer.team, offeredPlayers: ids });
        S.selectedMyTradePlayerId = null;
        S.currentTradeBlockOffers = [];
        UI.renderMyTradeBlock();
    }

    function handlePosting(playerId, accept) {
        if (S.isHost) E.processPostingDecision(S.myTeamName, playerId, accept);
        else Net.sendToHost({ type: 'ACTION_POSTING_DECISION', teamName: S.myTeamName, playerId, accept });
    }

    function handleResign(playerId, optionIdx, accept) {
        if (S.isHost) E.processResignAction(S.myTeamName, playerId, optionIdx, accept);
        else Net.sendToHost({ type: 'ACTION_RESIGN', teamName: S.myTeamName, playerId, optionIdx, accept });
    }

    function pickDraft(playerId) {
        if (S.isHost) E.processDraftPick(S.myTeamName, playerId);
        else Net.sendToHost({ type: 'ACTION_DRAFT_PICK', teamName: S.myTeamName, playerId });
    }

    function passDraft() {
        if (S.isHost) E.processDraftPass(S.myTeamName);
        else Net.sendToHost({ type: 'ACTION_DRAFT_PASS', teamName: S.myTeamName });
    }

    function toggleSeasonReady() {
        S.mySeasonReady = !S.mySeasonReady;
        const me = S.playersInRoom.find(p => p.peerId === S.myPeerId);
        if (me) me.isSeasonReady = S.mySeasonReady;
        if (S.isHost) Net.broadcastGameState();
        else Net.sendToHost({ type: 'TOGGLE_READY', peerId: S.myPeerId, ready: S.mySeasonReady });
    }

    // ─── Lobby & Session Actions ────────────────────────────────
    function onSelectTeamChange() {
        const team = $('select-team')?.value || C.KBO_TEAMS[0];
        const info = C.TEAM_MARKET_SIZES[team];
        const el = $('lobby-team-info');
        if (el && info) {
            el.innerHTML = `구단 규모: <b>${info.size} 마켓</b> · 기본 샐러리캡 <b>${info.baseCap}억 원</b>`;
        }
    }

    function startSingleGame() {
        S.myGMName = ($('input-gm-name')?.value || '').trim() || '단장';
        S.myTeamName = $('select-team')?.value || C.KBO_TEAMS[0];
        S.playersInRoom = [{ peerId: 'local', name: S.myGMName, teamName: S.myTeamName, isHost: true, isSeasonReady: true }];
        S.myPeerId = 'local';
        $('start-modal').style.display = 'none';
        E.startNewWorld(true);
        UI.toast(`${S.myTeamName} 감독님, v1.0 시즌을 시작합니다!`, 'success');
    }

    function hostMultiGame() {
        Net.initHost(code => {
            $('lobby-setup-area').style.display = 'none';
            $('lobby-waiting-area').style.display = 'block';
            $('room-code-text').textContent = code;
            UI.renderLobbyList();
            UI.toast(`멀티 방 생성 완료! 코드: ${code}`, 'success');
        });
    }

    function showJoinInput() {
        $('join-box').style.display = 'block';
    }

    function joinMultiGame() {
        Net.initGuest(() => {
            $('lobby-setup-area').style.display = 'none';
            $('lobby-waiting-area').style.display = 'block';
            $('room-code-text').textContent = ($('input-room-code')?.value || '').toUpperCase();
        });
    }

    function startMultiGame() {
        if (!S.isHost) return;
        $('start-modal').style.display = 'none';
        E.startNewWorld(false);
    }

    function copyRoomCode() {
        const code = $('room-code-text')?.textContent || '';
        if (!code || !navigator.clipboard) return;
        navigator.clipboard.writeText(code).then(() => UI.toast('방 코드가 복사되었습니다!', 'success'));
    }

    // ─── Save / Load / Cache Cleanup ────────────────────────────
    function saveGameFile() {
        const json = JSON.stringify(U.getFullGameStatePayload());
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `kbo_gm_v1_${S.myTeamName}_${S.currentYear}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000); // memory leak fix!
        UI.toast('저장 파일(.json) 다운로드 완료!', 'success');
    }

    function loadGameFile(input) {
        if (!S.isHost) {
            UI.toast('멀티플레이에서는 방장만 불러올 수 있습니다.', 'warn');
            return;
        }
        const f = input.files && input.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
            try {
                const data = JSON.parse(reader.result);
                U.migrateAndApplyState(data);
                $('start-modal').style.display = 'none';
                UI.appendLog(`📂 <b>[불러오기 완료]</b> ${S.currentYear}년 세이브를 v1.0 형식으로 자동 변환/로드했습니다.`);
                Net.broadcastGameState();
                UI.toast('세이브 파일을 불러왔습니다!', 'success');
            } catch (e) {
                alert('세이브 파일 파싱 오류: ' + e.message);
            } finally {
                input.value = '';
            }
        };
        reader.readAsText(f);
    }

    function clearGameCache() {
        if (S.logs.length > 40) S.logs.length = 40;
        const removed = E.enforcePlayerCap();
        UI.toast(`캐시 정리 완료! (정리된 비활성 선수: ${removed}명)`, 'success');
        UI.updateUI();
    }

    // ─── Cheats / Help / PIP ────────────────────────────────────
    function openCheatModal() { $('cheat-modal').style.display = 'flex'; }
    function closeCheatModal() { $('cheat-modal').style.display = 'none'; }

    function cheatAddCap() {
        S.playoffCapBonus += 30;
        UI.toast('샐러리캡 +30억 증가!', 'success');
        Net.broadcastGameState();
    }
    function cheatBuffTier1() {
        E.getMyRoster().filter(p => p.tier === 1).forEach(p => {
            p.current = Math.min(15, p.current + 1);
            p.potential = Math.max(p.current, p.potential);
            E.syncPlayerExpDerived(p);
        });
        UI.toast('1군 전원 능력치 +1 상승!', 'success');
        Net.broadcastGameState();
    }
    function cheatBoostExp() {
        E.getMyRoster().filter(p => p.tier === 1).forEach(p => E.grantPlayerExp(p, 250));
        UI.toast('1군 전원 경험치 +250 EXP 지급!', 'success');
        Net.broadcastGameState();
    }
    function cheatResetDeadCap() {
        S.teamDeadCapMap[S.myTeamName] = 0;
        S.teamLastSeasonCapPenaltyMap[S.myTeamName] = 0;
        UI.toast('데드캡 초기화 완료!', 'success');
        Net.broadcastGameState();
    }
    function cheatAddGMLevel() {
        E.grantGMExp(S.gmLevel * 50, '치트키 사용');
        UI.toast(`단장 Lv.${S.gmLevel} 달성!`, 'success');
        Net.broadcastGameState();
    }

    function showHelp(id) {
        const h = C.HELP_TEXT[id];
        if (!h) return;
        $('help-modal-title').textContent = h.title;
        $('help-modal-body').innerHTML = h.body;
        $('help-modal').style.display = 'flex';
    }
    function closeHelp() { $('help-modal').style.display = 'none'; }

    function openPipWindow() { $('pip-window').style.display = 'flex'; UI.renderPipUI(); }
    function closePipWindow() { $('pip-window').style.display = 'none'; }
    function togglePipMinimize() { $('pip-window').classList.toggle('minimized'); }
    function switchPipTab(tab) {
        S.pipTab = tab;
        ['alert', 'lineup', 'chat'].forEach(t => {
            const panel = $(`pip-panel-${t}`);
            const btn = $(`pip-tab-${t}`);
            if (panel) panel.style.display = t === tab ? 'block' : 'none';
            if (btn) btn.classList.toggle('active', t === tab);
        });
        if (tab === 'lineup') UI.renderPipUI();
    }

    function sendChat() {
        const inp = $('pip-chat-input');
        const text = (inp?.value || '').trim();
        if (!text) return;
        const me = S.playersInRoom.find(p => p.peerId === S.myPeerId);
        UI.addChat({ name: `${me ? me.name : S.myGMName}(${S.myTeamName})`, text }, true);
        inp.value = '';
    }

    function updateSoundVolume(val) {
        S.soundVolume = U.clamp(Number(val) / 100, 0, 1);
        const t = $('pip-sound-vol-text');
        if (t) t.textContent = `${Math.round(S.soundVolume * 100)}%`;
    }

    // ─── Boot ───────────────────────────────────────────────────
    function init() {
        const teamSel = $('select-team');
        if (teamSel) {
            teamSel.innerHTML = C.KBO_TEAMS.map(t => `<option value="${U.escHTML(t)}">${U.escHTML(t)}</option>`).join('');
            onSelectTeamChange();
        }
        const chatInp = $('pip-chat-input');
        if (chatInp) {
            chatInp.addEventListener('keydown', e => { if (e.key === 'Enter') sendChat(); });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    root.BGM.App = {
        switchTab,
        filterRoster,
        onRosterSearch,
        toggleRosterSort,
        switchMarket,
        filterMyTradeRoster,
        setWarFilter,
        setWarMetric,
        setWarTeamFilter,
        setWarSearch,
        setWarLimit,
        switchHistorySubTab,
        toggleTier,
        toggleLockTier2,
        toggleTradeProtection,
        releaseForeignPlayer,
        autoAssignFirstTier,
        renamePlayer,
        signMarketPlayer,
        passMarket,
        acceptTrade,
        declineTrade,
        selectMyTradePlayer,
        acceptTradeBlockOffer,
        handlePosting,
        handleResign,
        pickDraft,
        passDraft,
        toggleSeasonReady,
        onSelectTeamChange,
        startSingleGame,
        hostMultiGame,
        showJoinInput,
        joinMultiGame,
        startMultiGame,
        copyRoomCode,
        saveGameFile,
        loadGameFile,
        clearGameCache,
        openCheatModal,
        closeCheatModal,
        cheatAddCap,
        cheatBuffTier1,
        cheatBoostExp,
        cheatResetDeadCap,
        cheatAddGMLevel,
        showHelp,
        closeHelp,
        openPipWindow,
        closePipWindow,
        togglePipMinimize,
        switchPipTab,
        sendChat,
        updateSoundVolume
    };
})(window);
