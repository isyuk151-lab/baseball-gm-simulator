/* KBO GM Simulator v4.0 - App Controller & Boot */
(function (root) {
    const C = root.BGM.C;
    const U = root.BGM.U;
    const S = root.BGM.State;
    const E = root.BGM.Engine;
    const UI = root.BGM.UI;
    const Net = root.BGM.Net;

    const $ = id => document.getElementById(id);
    let autoSaveTimer = null;
    const SAVE_MAGIC = 'KBO_GM_SIM_SAVE';
    const SAVE_VERSION = 2;

    // ─── Primary Navigation (5 Tabs) ────────────────────────────
    function switchTab(tabId) {
        S.currentTab = tabId;
        document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
        document.querySelectorAll('nav.main-nav .nav-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tab === tabId);
        });
        const target = $(tabId);
        if (target) target.classList.add('active');
        if (tabId === 'season' || tabId === 'leaderboard') UI.renderWarRankings();
        if (tabId === 'history') UI.renderHistory();
        if (tabId === 'acquire') switchAcqSubTab(S.currentAcqSubTab || 'foreign');
        if (tabId === 'settings') UI.renderThemeButtons();
    }

    function onRosterTeamChange(teamName) {
        S.viewingTeamName = teamName || S.myTeamName;
        UI.renderRoster();
    }

    function spendFaToken() {
        if (!E.spendFaTokenForCap(S.myTeamName)) {
            UI.toast('사용 가능한 FA 토큰이 없습니다.', 'warn');
            return;
        }
        UI.toast('FA 토큰 1개 사용 → 샐러리캡 +0.5억 증액!', 'success');
        UI.updateUI();
    }

    function signMultiYear(id) {
        const yearsStr = prompt('비FA 다년계약 기간을 입력하세요 (2~4년, 연봉 프리미엄 +25% 적용):', '3');
        if (!yearsStr) return;
        const years = Number(yearsStr);
        if (!years || years < 2 || years > 4) {
            UI.toast('2~4년 사이로 입력해 주세요.', 'warn');
            return;
        }
        if (E.signMultiYearExtension(S.myTeamName, id, years)) {
            UI.toast(`비FA 다년계약(${years}년) 체결 완료!`, 'success');
            UI.updateUI();
        }
    }


    function switchAcqSubTab(sub) {
        if (sub === 'fa') sub = 'offseason'; // 기존 저장 UI 상태를 새 통합 탭으로 연결
        S.currentAcqSubTab = sub;
        const map = {
            foreign: 'acq-foreign-view',
            aiTrade: 'acq-aiTrade-view',
            myTrade: 'acq-myTrade-view',
            offseason: 'acq-offseason-view'
        };
        Object.entries(map).forEach(([k, id]) => {
            const el = $(id);
            if (el) el.style.display = k === sub ? 'block' : 'none';
            const btn = $(`acq-btn-${k}`);
            if (btn) btn.classList.toggle('active', k === sub);
        });
        if (sub === 'foreign') UI.renderMarket('foreign');
        if (sub === 'offseason') {
            UI.renderMarket('fa');
            UI.renderOffseason();
        }
        if (sub === 'myTrade') UI.renderMyTradeBlock();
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

    function filterDraftPosition(position) {
        S.draftPositionFilter = position || 'ALL';
        UI.renderOffseason();
    }

    function setDraftSortField(field) {
        if (!['position', 'age', 'current', 'potential'].includes(field)) return;
        if (S.draftSortField === field) S.draftSortOrder = S.draftSortOrder === 'asc' ? 'desc' : 'asc';
        else { S.draftSortField = field; S.draftSortOrder = 'asc'; }
        UI.renderOffseason();
    }

    function toggleDraftSortOrder() {
        S.draftSortOrder = S.draftSortOrder === 'asc' ? 'desc' : 'asc';
        UI.renderOffseason();
    }

    function autoAssignFirstTier() {
        E.autoAssignFirstTierForTeam(S.myTeamName);
        UI.toast('선수단 1군 28명 최적화 완료!', 'success');
        syncRosterAfterEdit();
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
        S.warViewLimit = Number(val) || 20;
        UI.renderWarRankings();
    }

    function switchHistorySubTab(subTab) {
        S.historySubTab = subTab;
        UI.renderHistory();
    }

    // ─── Themes & Settings ──────────────────────────────────────
    function setTheme(themeName) {
        S.theme = themeName || 'light';
        document.body.dataset.theme = S.theme;
        try { localStorage.setItem('bgm_theme', S.theme); } catch (_) {}
        UI.renderThemeButtons();
        UI.toast(`테마 적용 완료!`, 'success');
    }

    function updateSoundVolume(val) {
        S.soundVolume = U.clamp(Number(val) / 100, 0, 1);
        const t = $('settings-sound-vol-text');
        if (t) t.textContent = `${Math.round(S.soundVolume * 100)}%`;
    }

    function setSeasonPresentationEnabled(enabled) {
        S.seasonPresentationEnabled = !!enabled;
        try { localStorage.setItem('bgm_season_presentation', S.seasonPresentationEnabled ? 'on' : 'off'); } catch (_) {}
        UI.renderSettings();
        UI.renderSeasonFinale();
    }

    function setDebugMode(enabled) {
        S.debugMode = !!enabled;
        UI.renderSettings();
    }

    function changeManagedTeam() {
        const teamName = $('settings-team-select')?.value;
        if (!teamName || !C.KBO_TEAMS.includes(teamName)) return;
        if (teamName === S.myTeamName) {
            UI.toast('이미 담당 중인 구단입니다.', 'info');
            return;
        }
        if (S.isSingleMode) {
            S.myTeamName = teamName;
            S.salaryCap = C.TEAM_MARKET_SIZES[teamName].baseCap;
            S.viewingTeamName = teamName;
            UI.updateUI();
            UI.toast(`${teamName}으로 구단을 변경했습니다.`, 'success');
            return;
        }
        if (!Net.requestTeamChange(teamName)) {
            if (!S.isHost) UI.toast('방장에게 구단 변경 요청을 보내지 못했습니다.', 'error');
            return;
        }
        if (S.isHost) UI.toast(`${teamName}으로 담당 구단을 변경했습니다.`, 'success');
        UI.updateUI();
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
        if (!['OFFSEASON', 'FA_MARKET'].includes(S.phase)) { UI.toast('선수 방출은 오프시즌에만 가능합니다.', 'warn'); return; }
        const roster = E.getMyRoster();
        const idx = roster.findIndex(x => x.id === id);
        if (idx === -1) return;
        const p = roster[idx];
        if (!p.isRookieContract || p.isForeign) { UI.toast('방출은 첫 7년 신인계약 선수만 가능합니다.', 'warn'); return; }
        if (!confirm(`${p.name} 선수를 방출하시겠습니까?\n올해 연봉 ${p.salary}억이 데드캡으로 처리됩니다.`)) return;
        roster.splice(idx, 1);
        S.teamDeadCapMap[S.myTeamName] = (S.teamDeadCapMap[S.myTeamName] || 0) + p.salary;
        p.tier = 2;
        S.marketPool.foreign.push(p);
        E.logMsg(`👋 <b>[용병 방출]</b> ${S.myTeamName} ${p.name} (데드캡 +${p.salary}억)`);
        syncRosterAfterEdit();
    }

    function releasePlayer(id) {
        if (!['OFFSEASON', 'FA_MARKET'].includes(S.phase)) { UI.toast('선수 방출은 오프시즌에만 가능합니다.', 'warn'); return; }
        const p = E.getMyRoster().find(x => x.id === id);
        if (!p || p.isForeign) return;
        if (!p.isRookieContract || p.isFA || !(Number(p.contractYears) > 0 && Number(p.contractYears) <= 7)) {
            UI.toast('FA 선수와 7년 신인계약이 끝난 선수는 방출할 수 없습니다.', 'warn'); return;
        }
        if (!confirm(`${p.name} 선수를 방출할까요? 계약 기간은 유지됩니다. C- 이상이면 연봉 요구액을 20% 낮춰 FA 시장에 등록하고, C- 미만이면 FA 시장에 등록되지 않습니다.`)) return;
        if (S.isHost) E.releasePlayer(S.myTeamName, id);
        else Net.sendToHost({ type: 'ACTION_RELEASE_PLAYER', teamName: S.myTeamName, playerId: id });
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

    // ─── Market / Trade / Offseason ─────────────────────────────
    function signMarketPlayer(type, id, years, salary) {
        if (S.isHost) E.processMarketSign(S.myTeamName, type, id, years, salary);
        else Net.sendToHost({ type: 'ACTION_MARKET_SIGN', teamName: S.myTeamName, marketType: type, playerId: id, years, salary });
    }

    function passMarket(type) {
        if (S.isHost) E.processMarketPass(S.myTeamName, type);
        else Net.sendToHost({ type: 'ACTION_MARKET_PASS', teamName: S.myTeamName, marketType: type });
    }

    function acceptTrade(tradeId) {
        if (S.isHost) E.processTradeAccept(S.myTeamName, tradeId);
        else Net.sendToHost({ type: 'ACTION_TRADE_ACCEPT', teamName: S.myTeamName, tradeId });
    }

    function declineTrade(tradeId) {
        if (S.isHost) E.processTradeDecline(S.myTeamName, tradeId);
        else Net.sendToHost({ type: 'ACTION_TRADE_DECLINE', teamName: S.myTeamName, tradeId });
    }

    function declineAllTrades() {
        const pending = (S.tradeProposalsMap[S.myTeamName] || []).filter(trade => trade.status === 'PENDING');
        if (pending.length === 0) return;
        pending.forEach(trade => declineTrade(trade.id));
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

    function advanceFromBanner() {
        if (!S.isHost) {
            const pending = (S.tradeProposalsMap[S.myTeamName] || []).some(trade => trade.status === 'PENDING');
            if (pending && (S.phase === 'TRADE_1' || S.phase === 'TRADE_2')) {
                switchTab('acquire');
                switchAcqSubTab('aiTrade');
                return;
            }
            if (Net.requestSeasonAdvance(S.phase)) UI.toast('방장에게 시즌 진행을 요청했습니다.', 'info');
            else UI.toast('방장에게 진행 요청을 보내지 못했습니다.', 'error');
            return;
        }
        const p = S.phase;
        if (p === 'Q1_READY') E.simulateQuarter(1);
        else if (p === 'TRADE_1' || p === 'TRADE_2') {
            const pending = (S.tradeProposalsMap[S.myTeamName] || []).some(trade => trade.status === 'PENDING');
            if (pending) {
                switchTab('acquire');
                switchAcqSubTab('aiTrade');
                return;
            }
            E.simulateQuarter(p === 'TRADE_1' ? 2 : 3);
        }
        else if (p === 'PS_READY' || p === 'PS_IN_PROGRESS') E.advancePostseason();
        else if (p === 'OFFSEASON_READY') E.prepareOffseason();
        else if (p === 'FA_MARKET') E.startNextSeason();
    }

    function toggleSeasonReady() {
        S.mySeasonReady = !S.mySeasonReady;
        const me = S.playersInRoom.find(p => p.peerId === S.myPeerId);
        if (me) me.isSeasonReady = S.mySeasonReady;
        if (S.isHost) Net.broadcastGameState();
        else Net.sendToHost({ type: 'TOGGLE_READY', peerId: S.myPeerId, ready: S.mySeasonReady });
    }

    // ─── Lobby & Session ────────────────────────────────────────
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
        UI.toast(`${S.myTeamName} 단장님, v4.0 시즌을 시작합니다!`, 'success');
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

    function showJoinInput() { $('join-box').style.display = 'block'; }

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

    // ─── Save / Load ────────────────────────────────────────────
    function makeSaveEnvelope() {
        return { magic: SAVE_MAGIC, schemaVersion: SAVE_VERSION, savedAt: new Date().toISOString(), game: U.getFullGameStatePayload() };
    }

    function unwrapSave(data) {
        if (data && data.magic === SAVE_MAGIC) {
            if (!data.game || typeof data.game !== 'object') throw new Error('저장 파일에 게임 데이터가 없습니다.');
            return data.game;
        }
        return data; // 기존 버전 JSON 세이브도 계속 읽기
    }

    function validateSave(data) {
        const game = unwrapSave(data);
        if (!game || typeof game !== 'object' || !Number.isFinite(Number(game.currentYear)) || !game.allTeamRosters || typeof game.allTeamRosters !== 'object') {
            throw new Error('게임 저장 파일 형식이 올바르지 않습니다.');
        }
        return game;
    }

    function scheduleAutoSave() {
        if (!S.isHost) return;
        clearTimeout(autoSaveTimer);
        autoSaveTimer = setTimeout(() => {
            try { localStorage.setItem('kbo_gm_autosave_v2', JSON.stringify(makeSaveEnvelope())); }
            catch (e) { console.warn('자동 저장을 완료하지 못했습니다.', e); }
        }, 500);
    }

    function flushAutoSave() {
        clearTimeout(autoSaveTimer);
        if (!S.isHost) return;
        try { localStorage.setItem('kbo_gm_autosave_v2', JSON.stringify(makeSaveEnvelope())); }
        catch (e) { console.warn('자동 저장을 완료하지 못했습니다.', e); }
    }

    function applyLoadedSave(raw, sourceLabel) {
        const data = validateSave(raw);
        try { localStorage.setItem('kbo_gm_before_load_v2', JSON.stringify(makeSaveEnvelope())); } catch (_) {}
        U.migrateAndApplyState(data);
        E.ensureOverseasKoreans();
        S.viewingTeamName = S.myTeamName;
        $('start-modal').style.display = 'none';
        UI.appendLog(`📂 <b>[불러오기 완료]</b> ${S.currentYear}년 세이브 로드 완료${sourceLabel ? ` (${U.escHTML(sourceLabel)})` : ''}.`);
        Net.broadcastGameState();
        UI.updateUI();
        UI.toast('세이브 파일을 불러왔습니다!', 'success');
    }

    function saveGameFile() {
        const json = JSON.stringify(makeSaveEnvelope(), null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `kbo_gm_${S.myTeamName}_${S.currentYear}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        scheduleAutoSave();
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
                applyLoadedSave(JSON.parse(reader.result), f.name);
            } catch (e) {
                alert('세이브 파일 파싱 오류: ' + e.message);
            } finally {
                input.value = '';
            }
        };
        reader.readAsText(f);
    }

    function restoreAutoSave() {
        if (!S.isHost) { UI.toast('멀티플레이에서는 방장만 복구할 수 있습니다.', 'warn'); return; }
        try {
            const raw = localStorage.getItem('kbo_gm_autosave_v2');
            if (!raw) { UI.toast('복구할 자동 저장 파일이 없습니다.', 'warn'); return; }
            applyLoadedSave(JSON.parse(raw), '자동 저장');
        } catch (e) { alert('자동 저장 복구 오류: ' + e.message); }
    }

    // ─── Cheats & Help ──────────────────────────────────────────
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
        E.grantGMExp(100, '치트키 사용');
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

    // ─── Boot ───────────────────────────────────────────────────
    function init() {
        document.body.dataset.theme = S.theme || 'light';
        try { S.seasonPresentationEnabled = localStorage.getItem('bgm_season_presentation') !== 'off'; } catch (_) {}
        const teamSel = $('select-team');
        if (teamSel) {
            teamSel.innerHTML = C.KBO_TEAMS.map(t => `<option value="${U.escHTML(t)}">${U.escHTML(t)}</option>`).join('');
            onSelectTeamChange();
        }
        UI.renderThemeButtons();
        UI.renderSettings();
        window.addEventListener('beforeunload', flushAutoSave);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    root.BGM.App = {
        switchTab,
        switchAcqSubTab,
        onRosterTeamChange,
        autoAssignFirstTier,
        spendFaToken,
        signMultiYear,
        filterRoster,
        onRosterSearch,
        filterDraftPosition,
        setDraftSortField,
        toggleDraftSortOrder,
        toggleRosterSort,
        filterMyTradeRoster,
        setWarFilter,
        setWarMetric,
        setWarTeamFilter,
        setWarSearch,
        setWarLimit,
        switchHistorySubTab,
        setTheme,
        updateSoundVolume,
        setSeasonPresentationEnabled,
        setDebugMode,
        changeManagedTeam,
        toggleTier,
        toggleLockTier2,
        toggleTradeProtection,
        releaseForeignPlayer,
        releasePlayer,
        renamePlayer,
        signMarketPlayer,
        passMarket,
        acceptTrade,
        declineTrade,
        declineAllTrades,
        selectMyTradePlayer,
        acceptTradeBlockOffer,
        handlePosting,
        handleResign,
        pickDraft,
        passDraft,
        advanceFromBanner,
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
        restoreAutoSave,
        scheduleAutoSave,
        flushAutoSave,
        cheatAddCap,
        cheatBuffTier1,
        cheatBoostExp,
        cheatResetDeadCap,
        cheatAddGMLevel,
        showHelp,
        closeHelp
    };
})(window);
