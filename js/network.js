/* KBO GM Simulator v4.0 - PeerJS Multiplayer Network Layer */
(function (root) {
    const C = root.BGM.C;
    const U = root.BGM.U;
    const S = root.BGM.State;

    let peerLoaded = false;

    function loadPeerJS(callback) {
        if (window.Peer) {
            peerLoaded = true;
            if (callback) callback(true);
            return;
        }
        const script = document.createElement('script');
        script.src = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
        script.async = true;
        script.onload = () => {
            peerLoaded = !!window.Peer;
            if (callback) callback(peerLoaded);
        };
        script.onerror = () => {
            peerLoaded = false;
            if (callback) callback(false);
        };
        document.head.appendChild(script);
    }

    function sendSafe(conn, payload) {
        if (conn && conn.open) {
            try {
                conn.send(payload);
                return true;
            } catch (e) {
                console.warn('Peer send failed:', e);
            }
        }
        return false;
    }

    function broadcastPayload(payload) {
        if (!S.isHost) return;
        S.guestConns = S.guestConns.filter(c => c && c.open);
        S.guestConns.forEach(c => sendSafe(c, payload));
    }

    function broadcastGameState() {
        if (!S.isHost) return;
        const payload = { type: 'GAME_STATE_UPDATE', state: U.getFullGameStatePayload() };
        broadcastPayload(payload);
        if (root.BGM.UI && root.BGM.UI.updateUI) root.BGM.UI.updateUI();
    }

    function broadcastLobbyState() {
        if (!S.isHost) return;
        broadcastPayload({ type: 'LOBBY_UPDATE', players: S.playersInRoom });
        if (root.BGM.UI && root.BGM.UI.renderLobbyList) root.BGM.UI.renderLobbyList();
    }

    function sendToHost(payload) {
        if (S.isHost) return false;
        return sendSafe(S.hostConn, payload);
    }

    function requestTeamChange(teamName) {
        if (!C.KBO_TEAMS.includes(teamName)) return false;
        if (!S.isHost) return sendToHost({ type: 'CHANGE_TEAM_REQUEST', teamName });

        const hostPlayer = S.playersInRoom.find(player => player.peerId === S.myPeerId || player.isHost);
        if (!hostPlayer) return false;
        if (S.playersInRoom.some(player => player !== hostPlayer && player.teamName === teamName)) {
            if (root.BGM.UI && root.BGM.UI.toast) root.BGM.UI.toast('이미 다른 단장이 맡고 있는 구단입니다.', 'error');
            return false;
        }
        hostPlayer.teamName = teamName;
        S.myTeamName = teamName;
        S.salaryCap = C.TEAM_MARKET_SIZES[teamName].baseCap;
        resetAllReadies();
        broadcastGameState();
        return true;
    }

    function requestSeasonAdvance(expectedPhase) {
        return sendToHost({ type: 'REQUEST_SEASON_ADVANCE', expectedPhase });
    }

    function resetAllReadies() {
        S.playersInRoom.forEach(p => { p.isSeasonReady = false; });
        S.mySeasonReady = false;
    }

    function initHost(onReady) {
        const gmNameEl = document.getElementById('input-gm-name');
        const teamEl = document.getElementById('select-team');
        S.myGMName = (gmNameEl && gmNameEl.value.trim()) || '방장 단장';
        S.myTeamName = (teamEl && teamEl.value) || C.KBO_TEAMS[0];
        S.isHost = true;
        S.isSingleMode = false;

        loadPeerJS(ok => {
            if (!ok) {
                alert('멀티플레이 모듈(PeerJS) 로드에 실패했습니다. 네트워크 상태를 확인하거나 싱글플레이로 시작하세요.');
                return;
            }
            const code = Math.random().toString(36).substring(2, 8).toUpperCase();
            if (S.peer) {
                try { S.peer.destroy(); } catch (_) {}
            }
            S.peer = new Peer(code);
            S.peer.on('open', id => {
                S.myPeerId = id;
                S.playersInRoom = [{
                    peerId: id, name: S.myGMName, teamName: S.myTeamName, isHost: true, isSeasonReady: false
                }];
                S.guestConns = [];
                if (onReady) onReady(id);
            });
            S.peer.on('connection', conn => {
                conn.on('open', () => {
                    S.guestConns.push(conn);
                });
                conn.on('data', data => handleHostReceivedData(conn, data));
                conn.on('close', () => {
                    S.guestConns = S.guestConns.filter(c => c !== conn);
                    S.playersInRoom = S.playersInRoom.filter(p => p.peerId !== conn.peer);
                    broadcastLobbyState();
                    if (root.BGM.UI && root.BGM.UI.toast) root.BGM.UI.toast('게스트 연결이 종료되었습니다.', 'warn');
                });
            });
            S.peer.on('error', err => {
                console.error('Peer error:', err);
                alert('방 생성 중 오류가 발생했습니다: ' + (err.type || err.message));
            });
        });
    }

    function initGuest(onConnected) {
        const hostCode = (document.getElementById('input-room-code')?.value || '').trim().toUpperCase();
        if (!hostCode) {
            alert('방 코드를 입력해 주세요.');
            return;
        }
        S.myGMName = (document.getElementById('input-gm-name')?.value || '').trim() || '게스트 단장';
        S.myTeamName = document.getElementById('select-team')?.value || C.KBO_TEAMS[1];
        S.isHost = false;
        S.isSingleMode = false;

        loadPeerJS(ok => {
            if (!ok) {
                alert('PeerJS 로드에 실패했습니다. 네트워크 연결을 확인하세요.');
                return;
            }
            if (S.peer) {
                try { S.peer.destroy(); } catch (_) {}
            }
            S.peer = new Peer();
            S.peer.on('open', id => {
                S.myPeerId = id;
                const conn = S.peer.connect(hostCode);
                S.hostConn = conn;
                conn.on('open', () => {
                    sendSafe(conn, {
                        type: 'JOIN_REQUEST',
                        peerId: id,
                        name: S.myGMName,
                        teamName: S.myTeamName
                    });
                    if (onConnected) onConnected(hostCode);
                });
                conn.on('data', data => handleGuestReceivedData(data));
                conn.on('close', () => {
                    if (root.BGM.UI && root.BGM.UI.toast) root.BGM.UI.toast('방장과의 연결이 끊어졌습니다.', 'error');
                });
            });
            S.peer.on('error', err => {
                alert('방 접속 실패: ' + (err.type || err.message));
            });
        });
    }

    function handleHostReceivedData(conn, data) {
        if (!data || !data.type) return;
        const E = root.BGM.Engine;
        const UI = root.BGM.UI;
        const roomPlayer = data.type === 'JOIN_REQUEST'
            ? null
            : S.playersInRoom.find(player => player.peerId === conn.peer);
        if (data.type !== 'JOIN_REQUEST' && !roomPlayer) return;

        // A guest may only submit actions for the club assigned to that connection.
        // This keeps a stale or modified client from changing another player's roster.
        if (data.type.startsWith('ACTION_') && data.teamName !== roomPlayer?.teamName) {
            sendSafe(conn, {
                type: 'ACTION_REJECTED',
                message: `내 구단(${roomPlayer.teamName})에 대한 요청만 처리할 수 있습니다.`
            });
            return;
        }

        switch (data.type) {
            case 'CHANGE_TEAM_REQUEST': {
                const nextTeam = data.teamName;
                if (!C.KBO_TEAMS.includes(nextTeam)) {
                    sendSafe(conn, { type: 'TEAM_CHANGE_RESULT', ok: false, message: '선택한 구단을 찾을 수 없습니다.' });
                    break;
                }
                if (S.playersInRoom.some(player => player.peerId !== conn.peer && player.teamName === nextTeam)) {
                    sendSafe(conn, { type: 'TEAM_CHANGE_RESULT', ok: false, message: '이미 다른 단장이 맡고 있는 구단입니다.' });
                    break;
                }
                roomPlayer.teamName = nextTeam;
                resetAllReadies();
                sendSafe(conn, { type: 'TEAM_CHANGE_RESULT', ok: true, teamName: nextTeam });
                broadcastGameState();
                break;
            }
            case 'JOIN_REQUEST': {
                const taken = new Set(S.playersInRoom.map(player => player.teamName));
                const requestedTeam = C.KBO_TEAMS.includes(data.teamName) ? data.teamName : '';
                const assignedTeam = requestedTeam && !taken.has(requestedTeam)
                    ? requestedTeam
                    : C.KBO_TEAMS.find(team => !taken.has(team));
                if (!assignedTeam) {
                    sendSafe(conn, { type: 'JOIN_REJECTED', message: '빈 구단이 없습니다. 현재 방은 최대 10명까지 참여할 수 있습니다.' });
                    break;
                }
                S.playersInRoom = S.playersInRoom.filter(p => p.peerId !== data.peerId);
                S.playersInRoom.push({
                    peerId: data.peerId,
                    name: data.name || '게스트',
                    teamName: assignedTeam,
                    isHost: false,
                    isSeasonReady: false
                });
                sendSafe(conn, { type: 'JOIN_ACCEPTED', assignedTeam });
                broadcastLobbyState();
                break;
            }
            case 'TOGGLE_READY': {
                if (data.peerId !== conn.peer) return;
                roomPlayer.isSeasonReady = !!data.ready;
                broadcastGameState();
                break;
            }
            case 'REQUEST_SEASON_ADVANCE': {
                if (data.expectedPhase !== S.phase) {
                    sendSafe(conn, { type: 'SEASON_ADVANCE_REJECTED', message: '시즌 단계가 이미 바뀌었습니다. 화면을 확인해 주세요.' });
                    break;
                }
                if (root.BGM.App && root.BGM.App.advanceFromBanner) root.BGM.App.advanceFromBanner();
                break;
            }
            case 'ACTION_ROSTER_UPDATE': {
                if (data.teamName && Array.isArray(data.roster)) {
                    S.allTeamRosters[data.teamName] = data.roster.map(p => U.ensurePlayerFields(p, data.teamName));
                    broadcastGameState();
                }
                break;
            }
            case 'ACTION_MARKET_SIGN': {
                E.processMarketSign(data.teamName, data.marketType, data.playerId, data.years, data.salary);
                break;
            }
            case 'ACTION_MARKET_PASS': {
                E.processMarketPass(data.teamName, data.marketType);
                break;
            }
            case 'ACTION_RELEASE_PLAYER': {
                E.releasePlayer(data.teamName, data.playerId);
                break;
            }
            case 'ACTION_TRADE_ACCEPT': {
                E.processTradeAccept(data.teamName, data.tradeId);
                break;
            }
            case 'ACTION_TRADE_DECLINE': {
                E.processTradeDecline(data.teamName, data.tradeId);
                break;
            }
            case 'ACTION_POSTING_DECISION': {
                E.processPostingDecision(data.teamName, data.playerId, data.accept);
                break;
            }
            case 'ACTION_RESIGN': {
                E.processResignAction(data.teamName, data.playerId, data.optionIdx, data.accept);
                break;
            }
            case 'ACTION_DRAFT_PICK': {
                E.processDraftPick(data.teamName, data.playerId);
                break;
            }
            case 'ACTION_DRAFT_PASS': {
                E.processDraftPass(data.teamName);
                break;
            }
            case 'ACTION_DIRECT_TRADE': {
                E.applyDirectTrade(data.teamName, data.myPlayerId, data.targetTeam, data.offeredPlayers);
                break;
            }
            case 'CHAT_MSG': {
                if (data.msg) {
                    UI.addChat(data.msg, false);
                    broadcastPayload({ type: 'CHAT_MSG', msg: data.msg });
                }
                break;
            }
        }
    }

    function handleGuestReceivedData(data) {
        if (!data || !data.type) return;
        const UI = root.BGM.UI;
        const E = root.BGM.Engine;

        switch (data.type) {
            case 'JOIN_ACCEPTED': {
                if (data.assignedTeam) S.myTeamName = data.assignedTeam;
                UI.toast(`${S.myTeamName} 구단으로 입장했습니다!`, 'success');
                break;
            }
            case 'JOIN_REJECTED': {
                UI.toast(data.message || '방에 입장하지 못했습니다.', 'error');
                try { S.peer?.destroy(); } catch (_) {}
                break;
            }
            case 'TEAM_CHANGE_RESULT': {
                if (data.ok && C.KBO_TEAMS.includes(data.teamName)) {
                    S.myTeamName = data.teamName;
                    S.salaryCap = C.TEAM_MARKET_SIZES[data.teamName].baseCap;
                    UI.toast(`${data.teamName}으로 담당 구단을 변경했습니다.`, 'success');
                } else {
                    UI.toast(data.message || '구단 변경에 실패했습니다.', 'error');
                }
                UI.updateUI();
                break;
            }
            case 'ACTION_REJECTED': {
                UI.toast(data.message || '내 구단에 대한 요청만 처리할 수 있습니다.', 'error');
                break;
            }
            case 'SEASON_ADVANCE_REJECTED': {
                UI.toast(data.message || '시즌 진행 요청을 처리하지 못했습니다.', 'warn');
                break;
            }
            case 'LOBBY_UPDATE': {
                S.playersInRoom = data.players || [];
                UI.renderLobbyList();
                break;
            }
            case 'GAME_STATE_UPDATE': {
                document.getElementById('start-modal').style.display = 'none';
                // The host's snapshot describes shared league state. Keep this guest's
                // locally assigned club so every client controls its own selected team.
                const localTeamName = S.myTeamName;
                U.migrateAndApplyState(data.state);
                if (C.TEAM_MARKET_SIZES[localTeamName]) {
                    S.myTeamName = localTeamName;
                    S.salaryCap = C.TEAM_MARKET_SIZES[localTeamName].baseCap;
                }
                E.ensureOverseasKoreans();
                UI.updateUI();
                break;
            }
            case 'LOG_MSG': {
                UI.appendLog(data.msg);
                break;
            }
            case 'ALERT_MSG': {
                UI.setPipAlert(data.text);
                break;
            }
            case 'CHAT_MSG': {
                if (data.msg) UI.addChat(data.msg, false);
                break;
            }
        }
    }

    root.BGM.Net = {
        loadPeerJS,
        sendSafe,
        broadcastPayload,
        broadcastGameState,
        broadcastLobbyState,
        sendToHost,
        requestTeamChange,
        requestSeasonAdvance,
        resetAllReadies,
        initHost,
        initGuest
    };
})(window);
