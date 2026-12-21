/* KBO GM Simulator v3.0 - UI Renderer */
(function (root) {
    const C = root.BGM.C;
    const U = root.BGM.U;
    const S = root.BGM.State;
    const E = root.BGM.Engine;
    const RULES = root.BGM.Rules;
    const CH = root.BGM.Charts;
    let lastMovementPopupId = '';

    const $ = id => document.getElementById(id);

    function toast(msg, type = 'info') {
        const container = $('toast-container');
        if (!container) return;
        const el = document.createElement('div');
        el.className = `toast ${type}`;
        el.textContent = msg;
        container.appendChild(el);
        setTimeout(() => { el.remove(); }, 2800);
    }

    function showPlayerMovement(record) {
        if (!record || (record.id && record.id === lastMovementPopupId)) return;
        if (record.id) lastMovementPopupId = record.id;
        const container = $('toast-container');
        if (!container) return;
        const el = document.createElement('div');
        el.className = 'toast movement-toast';
        el.textContent = `주요 선수 이동 · ${record.text}`;
        container.appendChild(el);
        setTimeout(() => el.remove(), 5200);
    }

    function playChimeSound() {
        try {
            if (S.soundVolume <= 0) return;
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            const now = ctx.currentTime;
            const playTone = (freq, start, dur) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, start);
                gain.gain.setValueAtTime(S.soundVolume * 0.12, start);
                gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(start);
                osc.stop(start + dur);
            };
            playTone(587.33, now, 0.16);
            playTone(880.0, now + 0.09, 0.25);
        } catch (_) {}
    }

    function showStarAwakening(p) {
        if (!p) return;
        toast(`⭐ ${p.name} 스타 각성 · 능력 ${U.valToGrade(p.current)} / 잠재 ${U.valToGrade(p.potential)}`, 'success');
    }

    function closeStarAwakening() {
        const modal = $('star-awakening-modal');
        if (modal) modal.style.display = 'none';
    }

    function buildPostseasonBracketHTML(ps = {}, fallbackStandings = []) {
        const seeds = (ps.top5 || []).map(team => typeof team === 'string' ? team : team?.name).filter(Boolean);
        fallbackStandings.slice(0, 5).forEach(team => { if (seeds.length < 5) seeds.push(team.name); });
        const rounds = [
            { key: 'WC', title: '와일드카드', a: seeds[3], b: seeds[4], winner: ps.wcWinner, loser: ps.wcLoser },
            { key: 'SEMI', title: '준플레이오프', a: seeds[2], b: ps.wcWinner, winner: ps.semiWinner, loser: ps.semiPoLoser },
            { key: 'PO', title: '플레이오프', a: seeds[1], b: ps.semiWinner, winner: ps.poWinner, loser: ps.poLoser },
            { key: 'KS', title: '한국시리즈', a: seeds[0], b: ps.poWinner, winner: ps.ksWinner, loser: ps.ksRunnerUp }
        ];
        const teamNode = (team, round, slot) => {
            const active = ps.currentRound === round.key && (ps.teamA?.name === team || ps.teamB?.name === team);
            const wins = active ? (ps.teamA?.name === team ? ps.winsA : ps.winsB) : null;
            const label = team || (slot === 0 ? '대기' : '미정');
            return `<div class="bracket-team ${round.winner === team ? 'winner' : ''} ${round.loser === team ? 'loser' : ''} ${active ? 'active' : ''}"><span>${U.escHTML(label)}${round.winner === team ? ' ✓' : ''}</span>${active ? `<b>${wins}승</b>` : ''}</div>`;
        };
        return `<div class="postseason-bracket" role="group" aria-label="와일드카드부터 한국시리즈까지 포스트시즌 대진 트리">${rounds.map(round => `<section class="bracket-round ${ps.currentRound === round.key ? 'current' : ''}"><h4>${round.title}</h4><div class="bracket-match">${teamNode(round.a, round, 0)}${teamNode(round.b, round, 1)}</div>${round.winner ? `<div class="bracket-result"><small>승자</small><b>${U.escHTML(round.winner)}</b></div>` : `<div class="bracket-result pending"><small>진출팀</small><b>미정</b></div>`}</section>`).join('')}</div>`;
    }

    function buildPlayoffPlacementsHTML(ps = {}) {
        const placements = [
            ['우승', ps.ksWinner],
            ['준우승', ps.ksRunnerUp],
            ['플레이오프 탈락', ps.poLoser],
            ['준플레이오프 탈락', ps.semiPoLoser],
            ['와일드카드 탈락', ps.wcLoser]
        ].filter(([, team]) => team);
        return `<div class="finale-placement-list">${placements.map(([label, team], index) => `<div class="finale-placement"><b>${index + 1}</b><span>${label}</span><strong>${U.escHTML(team)}</strong></div>`).join('')}</div>`;
    }

    function showSeasonSummary(data) {
        const modal = $('season-summary-modal');
        if (!modal || !data) return;
        $('season-summary-kicker').textContent = `FINAL REPORT · ${data.year}`;
        $('season-summary-title').textContent = `${data.year} 시즌의 기록`;
        const standings = (data.standings || []).slice(0, 5).map((t, i) => `<div class="summary-rank-row"><b>${i + 1}위</b><span>${U.escHTML(t.name)}</span><small>${t.wins}승 ${t.losses}패 ${t.draws || 0}무</small></div>`).join('');
        const a = data.awards || {};
        const postseason = a.playoffs || {};
        const playoffBracket = {
            top5: postseason.top5,
            wcWinner: postseason.wildCardWinner, wcLoser: postseason.wildCardLoser,
            semiWinner: postseason.semiWinner, semiPoLoser: postseason.semiLoser,
            poWinner: postseason.playoffWinner, poLoser: postseason.playoffLoser,
            ksWinner: postseason.champion, ksRunnerUp: postseason.runnerUp
        };
        const playoffResults = [
            ['한국시리즈', postseason.champion, postseason.runnerUp],
            ['플레이오프', postseason.playoffWinner, postseason.playoffLoser],
            ['준플레이오프', postseason.semiWinner, postseason.semiLoser],
            ['와일드카드', postseason.wildCardWinner, postseason.wildCardLoser]
        ].filter(([, winnerTeam, loserTeam]) => winnerTeam || loserTeam).map(([round, winnerTeam, loserTeam]) =>
            `<div class="summary-round-result"><b>${round}</b><span>${U.escHTML(winnerTeam || '미정')} <i>승리</i></span><small>${loserTeam ? `${U.escHTML(loserTeam)} 탈락` : ''}</small></div>`
        ).join('');
        const winner = item => item ? `${U.escHTML(item.name)} <small>(${U.escHTML(item.team)})</small>` : '수상자 없음';
        const gg = (a.goldenGloves || []).map(g => `<span class="summary-chip">🧤 ${U.escHTML(g.position)} ${U.escHTML(g.name)}</span>`).join('') || '수상자 없음';
        $('season-summary-content').innerHTML = `
            <div class="summary-champion">🏆 한국시리즈 우승 <b>${U.escHTML(data.champion || '-')}</b><span>준우승 ${U.escHTML(data.runnerUp || '-')}</span></div>
            ${playoffResults ? `<section class="summary-round-results"><h3>포스트시즌 결과</h3><div>${playoffResults}</div></section>` : ''}
            <h3 class="summary-bracket-title">포스트시즌 대진 트리</h3>${buildPostseasonBracketHTML(playoffBracket, data.standings || [])}
            <div class="summary-columns"><section><h3>정규시즌 최종 순위</h3>${standings}</section><section><h3>시즌 수상 결과</h3><div class="summary-award">🏆 MVP <b>${winner(a.mvp)}</b></div><div class="summary-award">🌟 신인왕 <b>${winner(a.roy)}</b></div><div class="summary-award"><b>골든글러브</b><div class="summary-chip-list">${gg}</div></div></section></div>`;
        modal.style.display = 'flex';
        playChimeSound();
    }

    function closeSeasonSummary() {
        const modal = $('season-summary-modal');
        if (modal) modal.style.display = 'none';
    }

    function renderLog() {
        const box = $('game-log');
        if (!box) return;
        box.innerHTML = (S.logs || []).map(entry => {
            const markup = String(entry);
            if (markup.includes('class="log-tag"')) return markup;
            return markup.replace(/(<div class="log-entry">)(.*?)(<\/div>)/, (_, open, body, close) =>
                `${open}${body.replace(/<b>(\[[^\]]+\])<\/b>/, '<span class="log-tag"><b>$1</b></span>')}${close}`
            );
        }).join('');
    }

    function appendLog(msg) {
        S.logs.unshift(`<div class="log-entry">${msg}</div>`);
        if (S.logs.length > 150) S.logs.length = 150;
        renderLog();
    }

    function setPipAlert() {}
    function addChat() {}

    function renderLobbyList() {
        const list = $('connected-players-list');
        if (!list) return;
        if (S.playersInRoom.length === 0) {
            list.innerHTML = '<div style="font-size:0.8rem; color:var(--text-muted);">접속자 없음</div>';
            return;
        }
        list.innerHTML = S.playersInRoom.map(p => `
            <div class="lobby-player-item">
                <span>${p.isHost ? '👑' : '👤'} <b>${U.escHTML(p.name)}</b></span>
                <span class="tag-badge tag-foreign">${U.escHTML(p.teamName)}</span>
            </div>
        `).join('');
        const startBtn = $('start-game-btn');
        if (startBtn) startBtn.style.display = S.isHost ? 'inline-flex' : 'none';
    }

    function renderHeader() {
        const me = S.playersInRoom.find(p => p.peerId === S.myPeerId);
        const gmName = me ? me.name : S.myGMName;
        const roster = E.getMyRoster();
        const totalSal = E.getMyTotalSalary();
        const effCap = E.getEffectiveCap(S.myTeamName);
        const deadCap = S.teamDeadCapMap[S.myTeamName] || 0;

        const phaseLabels = {
            Q1_READY: '1분기 준비',
            TRADE_1: '1분기 완료',
            TRADE_2: '2분기 완료',
            TRADE_3: '3분기 완료',
            PS_READY: '포스트시즌 대기',
            PS_IN_PROGRESS: '포스트시즌 진행 중',
            OFFSEASON_READY: '오프시즌 대기',
            OFFSEASON: '오프시즌 진행 중'
        };

        const setText = (id, t) => { const el = $(id); if (el) el.textContent = t; };
        const stIdx = S.standings.findIndex(t => t.name === S.myTeamName);
        const mySt = stIdx >= 0 ? S.standings[stIdx] : null;
        const pw = E.calculateTeamPowerBreakdown(roster);
        const faCapBonus = S.tokenCapBonusMap[S.myTeamName] || 0;
        const tier1Count = roster.filter(p => p.tier === 1).length;
        const tier2Count = roster.filter(p => p.tier === 2).length;
        const winRate = mySt ? (mySt.rate || U.formatWinRate(mySt.wins, mySt.losses)) : '0.000';

        setText('current-year', `${S.currentYear}년`);
        setText('my-team-badge', `${S.myTeamName} · ${gmName}`);
        setText('banner-rank-stat', mySt ? `${stIdx + 1}위 (${mySt.wins}승 ${mySt.losses}패 · ${winRate})` : '-');
        setText('banner-power-stat', `${pw.overallGrade} (${pw.overallNum.toFixed(1)})`);
        setText('banner-pos-stat', `선발 ${pw.starterGrade} · 불펜 ${pw.relieverGrade} · 포수 ${pw.catcherGrade} · 내야수 ${pw.infieldGrade} · 외야수 ${pw.outfieldGrade}`);
        setText('banner-roster-stat', `1군 ${tier1Count}/28 · 2군 ${tier2Count}`);
        setText('gm-level-badge', `Lv.${S.gmLevel}`);
        setText('roster-count', String(roster.length));
        setText('banner-gm-exp-stat', `${S.gmExp}/100`);

        const advBtn = $('banner-advance-btn');
        if (advBtn) {
            const advLabelMap = {
                Q1_READY: '▶ 1분기 진행',
                TRADE_1: (S.tradeProposalsMap[S.myTeamName] || []).some(tr => tr.status === 'PENDING') ? '🤝 트레이드 확인' : '▶ 2분기 진행',
                TRADE_2: (S.tradeProposalsMap[S.myTeamName] || []).some(tr => tr.status === 'PENDING') ? '🤝 트레이드 확인' : '▶ 3분기 진행',
                TRADE_3: '▶ 4분기 진행',
                PS_READY: '🏆 포스트시즌',
                PS_IN_PROGRESS: '▶ PS 다음 경기',
                OFFSEASON_READY: '▶ 오프시즌 진입',
                OFFSEASON: '▶ 다음 시즌 개막'
            };
            advBtn.textContent = advLabelMap[S.phase] || '▶ 진행';
            advBtn.disabled = !S.isHost;
        }

        const phaseBtn = $('current-phase-badge');
        if (phaseBtn) {
            const readyText = S.mySeasonReady ? '⭕ 준비완료' : '❌ 대기';
            phaseBtn.textContent = `${phaseLabels[S.phase] || S.phase} · ${readyText}`;
            phaseBtn.classList.toggle('ready', !!S.mySeasonReady);
        }

        const salEl = $('total-salary');
        if (salEl) {
            salEl.textContent = `${totalSal} / ${effCap}억${deadCap > 0 ? ` (데드${deadCap})` : ''}`;
            salEl.style.color = totalSal > effCap ? 'var(--accent-red)' : 'var(--accent-blue)';
        }

        const roomBadge = $('header-room-badge');
        if (roomBadge) {
            if (S.isSingleMode || !S.myPeerId) roomBadge.style.display = 'none';
            else {
                roomBadge.style.display = 'inline-block';
                roomBadge.textContent = S.isHost ? `방:${S.myPeerId}` : `멀티(${S.playersInRoom.length})`;
            }
        }
    }

    function renderRosterKPIs() {}

    function playerSortVal(p, field) {
        if (field === 'exp') return Number(p.exp) || 0;
        if (field === 'warSeason') return Number(p.warSeasonRaw) || 0;
        return Number(p[field]) || 0;
    }

    function buildPlayerRowHTML(p, slot, isOtherTeam = false, teamName = S.viewingTeamName || S.myTeamName) {
        const badges = CH.getPlayerBadgesHTML(p, teamName);
        let slotHTML;
        if (p.isPostedInMLB) {
            slotHTML = `<span class="tier-badge tier-2">${p.isMLBMinor ? 'MiLB' : 'MLB'}</span>`;
        } else if (slot) {
            const cls = slot.role === '주전' ? 'slot-starter' : (slot.role === '후보' ? 'slot-backup' : 'slot-reserve');
            slotHTML = `<span class="slot-badge ${cls}">${slot.role}</span> <b style="font-size:0.74rem; color:var(--accent-blue);">${slot.name}</b>`;
        } else {
            slotHTML = `<span class="tier-badge ${p.tier === 1 ? 'tier-1' : 'tier-2'}">${p.tier === 1 ? '1군' : '2군'}</span>`;
        }

        const tradeBtn = isOtherTeam ? '-' : (p.isUntradeable
            ? `<button class="btn btn-xs btn-danger" onclick="BGM.App.toggleTradeProtection('${p.id}')">🛡️불가</button>`
            : `<button class="btn btn-xs btn-neutral" onclick="BGM.App.toggleTradeProtection('${p.id}')">🔓가능</button>`);

        let actions;
        const isActiveRookieDeal = !!p.isRookieContract && Number(p.contractYears) > 0 && Number(p.contractYears) <= 7 && !p.isForeign && !p.isFA;
        const canRelease = ['OFFSEASON', 'FA_MARKET'].includes(S.phase) && isActiveRookieDeal;
        const releaseDisabledReason = !['OFFSEASON', 'FA_MARKET'].includes(S.phase)
            ? '오프시즌에만 방출할 수 있습니다'
            : 'FA 선수와 7년 신인계약이 끝난 선수는 방출할 수 없습니다';
        if (isOtherTeam) {
            actions = `<span style="font-size:0.72rem; color:var(--text-muted);">열람 전용</span>`;
        } else if (p.isPostedInMLB) {
            actions = `<span style="color:var(--accent-blue); font-weight:700; font-size:0.74rem;">${p.isMLBMinor ? '마이너리그' : 'MLB 해외진출'}</span>`;
        } else if (p.tier === 1) {
            const canMulti = false;
            actions = `
                <div style="display:flex; gap:3px; justify-content:center; flex-wrap:wrap;">
                    <button class="btn btn-xs btn-warning" onclick="BGM.App.toggleTier('${p.id}')">말소</button>
                    ${canMulti ? `<button class="btn btn-xs btn-info" onclick="BGM.App.signMultiYear('${p.id}')" title="비FA 다년계약 (프리미엄 포함)">다년</button>` : ''}
                    <button class="btn btn-xs btn-danger" ${canRelease ? '' : `disabled title="${releaseDisabledReason}"`} onclick="BGM.App.releasePlayer('${p.id}')">방출</button>
                </div>`;
        } else {
            actions = `
                <div style="display:flex; gap:3px; justify-content:center;">
                    <button class="btn btn-xs btn-success" onclick="BGM.App.toggleTier('${p.id}')">콜업</button>
                    <button class="btn btn-xs ${p.isLockedToTier2 ? 'btn-purple' : 'btn-neutral'}" onclick="BGM.App.toggleLockTier2('${p.id}')">${p.isLockedToTier2 ? '🔒' : '🔓'}</button>
                    <button class="btn btn-xs btn-danger" ${canRelease ? '' : `disabled title="${releaseDisabledReason}"`} onclick="BGM.App.releasePlayer('${p.id}')">방출</button>
                </div>`;
        }

        const sWar = Number(p.warSeason) || 0;
        return `
            <tr class="player-row-clickable">
                <td>${slotHTML}</td>
                <td><b>${U.escHTML(p.position)}</b></td>
                <td style="text-align:left; white-space:nowrap;"><span class="player-name-link" onclick="BGM.UI.openPlayerBioModal('${p.id}')" title="클릭하여 상세 약력 보기">${U.escHTML(p.name)}</span>${badges}</td>
                <td>${p.age}세 <span style="color:var(--text-muted); font-size:0.72rem;">(${p.teamTenure || 1}년)</span></td>
                <td>${CH.getGradeBadgeHTML(p.current)}</td>
                <td>${CH.getExpCellHTML(p)}</td>
                <td>${CH.getGradeBadgeHTML(p.potential)}</td>
                <td><b style="color:${sWar < 0 ? 'var(--accent-red)' : 'var(--accent-blue)'};">${sWar.toFixed(1)}</b></td>
                <td><b>${p.salary}억</b> <span class="contract-pill ${p.contractYears >= 3 ? 'long' : ''}">${p.contractYears}년</span></td>
                <td>${tradeBtn}</td>
                <td>${actions}</td>
            </tr>
        `;
    }

    function renderRoster() {
        const teamSel = $('roster-team-select');
        if (teamSel && teamSel.options.length <= 1) {
            teamSel.innerHTML = `<option value="ALL">전체 구단</option>` + C.KBO_TEAMS.map(t => `<option value="${U.escHTML(t)}">${t === S.myTeamName ? `내 구단: ${U.escHTML(t)}` : U.escHTML(t)}</option>`).join('');
            teamSel.value = S.viewingTeamName || S.myTeamName;
        }
        const targetTeam = S.viewingTeamName || S.myTeamName;
        const isOther = targetTeam !== S.myTeamName;
        const tbody = $('roster-list');
        if (!tbody) return;
        const myRoster = targetTeam === 'ALL' ? C.KBO_TEAMS.flatMap(team => S.allTeamRosters[team] || []) : (S.allTeamRosters[targetTeam] || []);
        const q = (S.rosterSearchQuery || '').trim().toLowerCase();
        const matchSearch = p => !q || p.name.toLowerCase().includes(q) || p.position.toLowerCase().includes(q);
        const sorter = (a, b) => {
            const va = playerSortVal(a, S.rosterSortField);
            const vb = playerSortVal(b, S.rosterSortField);
            return S.rosterSortOrder === 'asc' ? va - vb : vb - va;
        };

        const rows = [];
        const slots = E.assignLineupSlotsForRoster(myRoster);
        if (S.currentPosFilter === 'POSTING') S.currentPosFilter = 'MLB';

        if (S.currentPosFilter === 'MLB') {
            const overseas = Object.entries(S.postedPlayersMap || {}).flatMap(([sourceTeam, players]) =>
                (players || []).filter(matchSearch).map(p => ({ ...p, isPostedInMLB: true, tier: 0, sourceTeam }))
            ).sort(sorter);
            if (overseas.length) {
                rows.push(`<tr class="section-divider-row"><td colspan="11">🌎 MLB 및 마이너리그 해외진출 선수 (${overseas.length}명)</td></tr>`);
                overseas.forEach(p => rows.push(buildPlayerRowHTML(p, null, true, p.originTeam || (p.sourceTeam === '무소속' ? '무소속' : p.sourceTeam))));
            }
        } else if (targetTeam === 'ALL') {
            C.KBO_TEAMS.forEach(team => {
                const teamPlayers = (S.allTeamRosters[team] || []).filter(matchSearch).sort(sorter);
                if (teamPlayers.length) {
                    rows.push(`<tr class="section-divider-row"><td colspan="11">${U.escHTML(team)} · ${teamPlayers.length}명</td></tr>`);
                    teamPlayers.forEach(p => rows.push(buildPlayerRowHTML(p, null, true, team)));
                }
            });
        } else if (S.currentPosFilter === '2군') {
            const list = myRoster.filter(p => p.tier === 2 && matchSearch(p)).sort(sorter);
            list.forEach(p => rows.push(buildPlayerRowHTML(p, null, isOther)));
        } else if (S.currentPosFilter === 'POSTING') {
            const active = myRoster.filter(p =>
                ((!p.isLegend && p.teamTenure >= 7 && p.current >= 12) ||
                 (p.isLegend && p.teamTenure >= 5 && p.current >= 12) ||
                 p.hasMLBBadge) && matchSearch(p)
            );
            const posted = (S.postedPlayersMap[targetTeam] || []).filter(matchSearch).map(p => ({ ...p, isPostedInMLB: true, tier: 0 }));
            [...active, ...posted].sort(sorter).forEach(p => rows.push(buildPlayerRowHTML(p, null, isOther)));
        } else {
            let filteredSlots = slots;
            if (S.currentPosFilter !== 'ALL' && S.currentPosFilter !== '1군') {
                filteredSlots = slots.filter(s =>
                    s.group === S.currentPosFilter ||
                    (s.group === '지명타자' && (S.currentPosFilter === '내야수' || S.currentPosFilter === '외야수'))
                );
            }
            const t1Entries = filteredSlots.filter(s => s.player && matchSearch(s.player));
            // Always honor user sort selection across 1군 rows too!
            if (S.rosterSortField && S.rosterSortOrder) {
                t1Entries.sort((a, b) => sorter(a.player, b.player));
            }
            t1Entries.forEach(slot => rows.push(buildPlayerRowHTML(slot.player, slot, isOther)));

            if (S.currentPosFilter === 'ALL') {
                const t2 = myRoster.filter(p => p.tier === 2 && matchSearch(p)).sort(sorter);
                if (t2.length > 0) {
                    rows.push(`<tr class="section-divider-row"><td colspan="11">👥 2군 육성 선수단 (${t2.length}명)</td></tr>`);
                    t2.forEach(p => rows.push(buildPlayerRowHTML(p, null, isOther)));
                }
            }
        }

        // Update sort button active indicators
        document.querySelectorAll('.sort-btn[data-sort]').forEach(btn => {
            const active = btn.dataset.sort === S.rosterSortField;
            btn.classList.toggle('active', active);
            btn.textContent = active ? (S.rosterSortOrder === 'asc' ? '▲' : '▼') : '▲▼';
        });

        tbody.innerHTML = rows.join('') || `<tr><td colspan="11" style="padding:22px; color:var(--text-muted);">표시할 선수가 없습니다.</td></tr>`;
    }

    // ─── Season & Integrated WAR Leaderboard ────────────────────
    function renderStandings() {
        const tbody = $('standings-list');
        if (!tbody) return;
        tbody.innerHTML = S.standings.map((t, idx) => {
            const isMy = t.name === S.myTeamName;
            const roster = S.allTeamRosters[t.name] || [];
            const sal = roster.reduce((s, p) => s + (Number(p.salary) || 0), 0);
            const cap = E.getEffectiveCap(t.name);
            const isHuman = S.playersInRoom.some(p => p.teamName === t.name) || isMy;
            const lc = S.aiTeamLifecycleMap[t.name];
            const lcLabel = !isHuman && lc ? ` · ${C.LIFECYCLE_LABELS[lc.phase] || ''}` : '';
            return `
                <tr class="${isMy ? 'my-team-row' : ''}">
                    <td><b>${idx + 1}</b></td>
                    <td><span class="player-name-link team-name-link" onclick="BGM.UI.openTeamCapModal('${U.escHTML(t.name)}')" title="클릭하여 팀 샐러리캡 보기"><b>${U.escHTML(t.name)}</b></span></td>
                    <td>${U.escHTML(t.gmInfo || '컴퓨터 AI')}${lcLabel}</td>
                    <td>${CH.getGradeBadgeHTML(t.powerNum)}</td>
                    <td style="color:${isHuman && sal > cap ? 'var(--accent-red)' : 'inherit'}; font-weight:${isHuman && sal > cap ? '800' : '600'};">${isHuman ? `${sal}억 / ${cap}억` : '-'}</td>
                    <td>${t.wins}</td>
                    <td>${t.losses}</td>
                    <td>${t.draws}</td>
                    <td><b>${t.rate || U.formatWinRate(t.wins, t.losses)}</b></td>
                </tr>
            `;
        }).join('');
    }

    function renderSeasonControls() {
        const p = S.phase;
        const setDisabled = (id, d) => { const el = $(id); if (el) el.disabled = !S.isHost || d; };
        const pendingTrade = (S.tradeProposalsMap[S.myTeamName] || []).some(tr => tr.status === 'PENDING');
        setDisabled('sim-q1-btn', p !== 'Q1_READY');
        setDisabled('sim-q2-btn', p !== 'TRADE_1');
        setDisabled('sim-q3-btn', p !== 'TRADE_2');
        if ($('sim-q2-btn')) $('sim-q2-btn').textContent = pendingTrade && p === 'TRADE_1' ? '🤝 트레이드 확인' : '2. 2분기 (49~96G)';
        if ($('sim-q3-btn')) $('sim-q3-btn').textContent = pendingTrade && p === 'TRADE_2' ? '🤝 트레이드 확인' : '3. 3분기 (97~144G)';
        setDisabled('ps-btn', !(p === 'PS_READY' || p === 'PS_IN_PROGRESS'));
        setDisabled('next-year-btn', p !== 'OFFSEASON_READY');
        setDisabled('start-new-season-btn', p !== 'FA_MARKET');

        const descMap = {
            Q1_READY: ['1분기 준비 중 (1~48G)', '1분기 진행 버튼을 눌러 시즌을 개막하세요.'],
            TRADE_1: ['1분기 완료', pendingTrade ? '트레이드 확인을 누르세요. 전부 처리하면 시즌 진행으로 돌아옵니다.' : '트레이드가 끝났습니다. 2분기를 진행하세요.'],
            TRADE_2: ['2분기 완료', pendingTrade ? '트레이드 확인을 누르세요. 전부 처리하면 시즌 진행으로 돌아옵니다.' : '트레이드가 끝났습니다. 3분기를 진행하세요.'],
            TRADE_3: ['3분기 완료', '정규시즌 144경기가 끝났습니다. 포스트시즌을 진행하세요.'],
            PS_READY: ['정규시즌(144G) 종료', '포스트시즌 개막 버튼을 눌러 가을야구를 시작하세요.'],
            PS_IN_PROGRESS: [`${C.ROUND_NAMES[S.psData.currentRound] || '포스트시즌'} 진행 중`, `${S.psData.teamA?.name || ''} ${S.psData.winsA}승 vs ${S.psData.teamB?.name || ''} ${S.psData.winsB}승`],
            OFFSEASON_READY: ['한국시리즈 & 시상식 종료', '오프시즌 진입 버튼을 눌러 재계약과 드래프트를 진행하세요.'],
            OFFSEASON: ['오프시즌 진행 중', '재계약·포스팅·드래프트 후 오프시즌 화면에서 FA 시장 집계 및 진행을 누르세요.'],
            FA_MARKET: ['FA 시장 진행 중', '1차와 2차 시장을 마친 뒤 다음 시즌을 개막하세요.']
        };
        const [title, desc] = descMap[p] || [p, ''];
        if ($('banner-phase-title')) $('banner-phase-title').textContent = `📌 ${title}`;
        if ($('banner-phase-desc')) $('banner-phase-desc').textContent = desc;
        if ($('banner-power-line')) {
            const pw = E.calculateTeamPowerBreakdown(E.getMyRoster());
            $('banner-power-line').innerHTML = `내 팀 전력: <b>${pw.overallGrade} (${pw.overallNum.toFixed(2)})</b> · 평균 선수단 <b>${CH.getExpRoleLabel(pw.avgExpLevel)}</b>`;
        }
        renderSeasonFinale();
        const readyList = $('season-ready-status-list');
        if (readyList) {
            const humans = S.playersInRoom.length > 0 ? S.playersInRoom : [{ name: S.myGMName, teamName: S.myTeamName, isSeasonReady: S.mySeasonReady }];
            readyList.innerHTML = humans.map(h =>
                `<span class="ready-chip ${h.isSeasonReady ? 'ready' : ''}">${U.escHTML(h.name)}(${U.escHTML(h.teamName)}): ${h.isSeasonReady ? '⭕ 준비' : '❌ 대기'}</span>`
            ).join('');
        }
    }

    function renderSeasonFinale() {
        const panel = $('season-finale-panel');
        if (!panel) return;
        const active = ['PS_READY', 'PS_IN_PROGRESS', 'OFFSEASON_READY', 'OFFSEASON', 'FA_MARKET'].includes(S.phase);
        panel.style.display = active ? 'block' : 'none';
        if (!active) return;
        const postseasonActive = ['PS_READY', 'PS_IN_PROGRESS'].includes(S.phase);
        const finaleColumns = panel.querySelector('.finale-columns');
        if (finaleColumns) finaleColumns.classList.toggle('bracket-only', postseasonActive);
        const awardCard = panel.querySelector('.finale-award-card');
        if (awardCard) awardCard.style.display = postseasonActive ? 'none' : '';
        const summaryButton = panel.querySelector('.finale-heading > .btn');
        if (summaryButton) summaryButton.style.display = postseasonActive ? 'none' : '';
        const ps = S.psData || {};
        const playoff = $('season-playoff-result');
        if (playoff) {
            const seeds = ps.top5 || (S.phase === 'PS_READY' ? S.standings.slice(0, 5) : []);
            const postseasonContent = postseasonActive
                ? buildPostseasonBracketHTML({ ...ps, top5: seeds }, S.standings)
                : buildPlayoffPlacementsHTML(ps);
            playoff.innerHTML = `<div class="finale-champion"><span>${S.currentYear} KBO 포스트시즌</span><strong>${ps.ksWinner ? `🏆 ${U.escHTML(ps.ksWinner)}` : '진행 중'}</strong><small>${ps.ksRunnerUp ? `한국시리즈 준우승 · ${U.escHTML(ps.ksRunnerUp)}` : '정규시즌 상위 5개 팀 대진'}</small></div>${postseasonContent}`;
        }
        const a = (S.awardsHistory || []).find(item => item.year === S.currentYear) || {};
        const presentationEnabled = S.seasonPresentationEnabled !== false;
        const goldenGloves = Array.isArray(a.goldenGloves) ? a.goldenGloves : [];
        const finalStage = goldenGloves.length + 1;
        const stage = presentationEnabled ? Math.min(finalStage, Math.max(0, Number(S.seasonRevealStage) || 0)) : finalStage;
        const reveal = $('season-award-reveal');
        const button = $('season-award-reveal-btn');
        const skipButton = $('season-award-skip-btn');
        const playerLine = item => item ? `${U.escHTML(item.name)} <small>${U.escHTML(item.team)} · WAR ${Number(item.war || 0).toFixed(1)}</small>` : '수상자 없음';
        if (reveal) {
            const visibleGoldenGloves = goldenGloves.slice(0, Math.min(stage, goldenGloves.length)).map(g => `<div class="finale-gg-entry"><span>${U.escHTML(g.position)}</span><b>${U.escHTML(g.name)}</b><small>${U.escHTML(g.team)} · WAR ${Number(g.war || 0).toFixed(1)}</small></div>`).join('') || '<div class="finale-empty">올해 수상자가 없습니다.</div>';
            reveal.innerHTML = stage === 0 && goldenGloves.length > 0
                ? `<div class="finale-award-kicker">AWARDS NIGHT · ${S.currentYear}</div><div class="finale-award-icon">🧤</div><h3>골든글러브</h3><p>각 포지션 수상자를 한 명씩 공개합니다.</p><div class="finale-awaiting">첫 수상자를 기다리는 중</div>`
                : `<div class="finale-award-kicker">GOLDEN GLOVE · WINNERS</div><h3>올해의 골든글러브</h3><div class="finale-gg-grid">${visibleGoldenGloves}</div>${stage === goldenGloves.length ? `<div class="finale-next-hint">다음 발표 · 정규시즌 MVP</div>` : ''}${stage > goldenGloves.length ? `<div class="finale-mvp-spotlight"><div class="finale-award-kicker">MOST VALUABLE PLAYER</div><div class="finale-award-icon mvp">🏆</div><h3>정규시즌 MVP</h3><div class="finale-mvp-name">${playerLine(a.mvp)}</div><div class="finale-final-note">${S.currentYear} 시즌 최고의 선수</div></div>` : ''}`;
        }
        if (button) {
            button.style.display = !presentationEnabled || stage >= finalStage ? 'none' : '';
            button.disabled = !S.isHost;
            button.textContent = stage < goldenGloves.length
                ? (stage === 0 ? '🧤 첫 골든글러브 공개' : `🧤 다음 골든글러브 공개 (${stage + 1}/${goldenGloves.length})`)
                : '🏆 MVP 발표';
        }
        if (skipButton) { skipButton.style.display = presentationEnabled && stage < finalStage ? '' : 'none'; skipButton.disabled = !S.isHost; }
    }

    function revealSeasonAward() {
        if (!S.isHost) return;
        const awards = (S.awardsHistory || []).find(item => item.year === S.currentYear) || {};
        const finalStage = (awards.goldenGloves || []).length + 1;
        S.seasonRevealStage = Math.min(finalStage, (Number(S.seasonRevealStage) || 0) + 1);
        renderSeasonFinale();
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function skipSeasonAwards() {
        if (!S.isHost) return;
        const awards = (S.awardsHistory || []).find(item => item.year === S.currentYear) || {};
        S.seasonRevealStage = (awards.goldenGloves || []).length + 1;
        renderSeasonFinale();
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function openSeasonSummary() {
        const record = (S.awardsHistory || []).find(item => item.year === S.currentYear) || {};
        showSeasonSummary({ year: S.currentYear, standings: S.standings, champion: record.playoffs?.champion, runnerUp: record.playoffs?.runnerUp, awards: record });
    }

    function renderWarRankings() {
        const pBody = $('war-pitcher-list');
        const bBody = $('war-batter-list');
        if (!pBody || !bBody) return;
        const circles = $('war-team-circles');
        const playerTables = $('war-player-leaderboards');
        const teamSel = $('war-team-filter');
        if (teamSel && teamSel.options.length <= 1) {
            teamSel.innerHTML = `<option value="ALL">전체 구단</option>` +
                C.KBO_TEAMS.map(t => `<option value="${U.escHTML(t)}">${U.escHTML(t)}</option>`).join('');
            teamSel.value = S.warViewTeam;
        }

        if (S.warViewMetric === 'teamCareer') {
            if (playerTables) playerTables.style.display = 'none';
            if (circles) circles.style.display = 'grid';
            renderTeamCareerWar(circles);
            return;
        }
        if (playerTables) playerTables.style.display = '';
        if (circles) circles.style.display = 'none';

        const all = [];
        const isCareer = S.warViewMetric === 'career';
        C.KBO_TEAMS.forEach(team => {
            (S.allTeamRosters[team] || []).forEach(p => {
                if (p.tier === 1) all.push({ ...p, currentTeam: team });
            });
        });
        if (isCareer) {
            const activeIds = new Set(all.map(p => p.id));
            (S.war50Leaderboard || []).forEach(p => {
                if (!activeIds.has(p.id)) all.push({ ...p, currentTeam: p.currentTeam || p.teamName || '' });
            });
        }

        let filtered = all;
        if (S.warViewTeam !== 'ALL') filtered = filtered.filter(p => p.currentTeam === S.warViewTeam);
        const q = (S.warViewSearch || '').trim().toLowerCase();
        if (q) filtered = filtered.filter(p => p.name.toLowerCase().includes(q) || p.currentTeam.toLowerCase().includes(q));

        const sortFn = (a, b) => isCareer
            ? (b.warCareerRaw || 0) - (a.warCareerRaw || 0)
            : (b.warSeasonRaw || 0) - (a.warSeasonRaw || 0);
        const limit = S.warViewLimit || 20;

        const renderRows = list => list.sort(sortFn).slice(0, limit).map(p => {
            const w = isCareer ? (Number(p.warCareer) || 0) : (Number(p.warSeason) || 0);
            return `
                <tr class="${p.currentTeam === S.myTeamName ? 'my-team-row' : ''}">
                    <td>${U.escHTML(p.position)}</td>
                    <td style="text-align:left; white-space:nowrap;"><span class="player-name-link" onclick="BGM.UI.openPlayerBioModal('${p.id}')">${U.escHTML(p.name)}</span>${CH.getPlayerBadgesHTML(p, p.currentTeam)}${isCareer && (Number(p.warCareer) || 0) >= 50 ? '<span class="tag-badge tag-legend">WAR 50+ 보존</span>' : ''}</td>
                    <td style="white-space:nowrap;">${U.escHTML(p.currentTeam.split(' ')[0])}</td>
                    <td><b style="color:${w < 0 ? 'var(--accent-red)' : 'var(--accent-blue)'};">${w.toFixed(1)}</b></td>
                </tr>
            `;
        }).join('') || `<tr><td colspan="4" style="padding:14px; color:var(--text-muted);">데이터 없음</td></tr>`;

        pBody.innerHTML = renderRows(filtered.filter(p => p.position === '선발' || p.position === '불펜'));
        bBody.innerHTML = renderRows(filtered.filter(p => p.position === '포수' || p.position === '내야수' || p.position === '외야수'));
    }

    function renderTeamCareerWar(container) {
        if (!container) return;
        const records = new Map();
        (S.teamCareerWarRecords || []).forEach(p => records.set(p.id, p));
        (S.war50Leaderboard || []).forEach(p => records.set(p.id, p));
        C.KBO_TEAMS.forEach(team => (S.allTeamRosters[team] || []).forEach(p => records.set(p.id, { ...p, currentTeam: team })));
        C.KBO_TEAMS.forEach(team => (S.postedPlayersMap[team] || []).forEach(p => records.set(p.id, { ...p, currentTeam: team })));

        const teams = C.KBO_TEAMS.filter(team => S.warViewTeam === 'ALL' || team === S.warViewTeam).map(team => {
            const players = [...records.values()];
            // 합계와 원형 그래프는 같은 자격 기준 및 상위 인원으로 계산합니다.
            const contributors = players
                .map(p => ({ id: p.id, name: p.name, position: p.position, war: Number(p.teamWarMap?.[team]) || 0 }))
                .filter(p => p.war >= RULES.WAR.teamMinPlayerWar)
                .sort((a, b) => b.war - a.war)
                .slice(0, RULES.WAR.teamContributorLimit);
            const totalWar = contributors.reduce((sum, p) => sum + p.war, 0);
            return { team, totalWar, contributors };
        });
        const search = (S.warViewSearch || '').trim().toLowerCase();
        const visibleTeams = teams.filter(item => !search || item.team.toLowerCase().includes(search) || item.contributors.some(p => p.name.toLowerCase().includes(search)));
        const maxTeamWar = Math.max(1, ...visibleTeams.map(t => Math.max(0, t.totalWar)));
        const mixHex = (fromHex, toHex, amount) => {
            const from = fromHex.match(/[\da-f]{2}/gi).map(value => parseInt(value, 16));
            const to = toHex.match(/[\da-f]{2}/gi).map(value => parseInt(value, 16));
            return `#${from.map((value, i) => Math.round(value * (1 - amount) + to[i] * amount).toString(16).padStart(2, '0')).join('')}`;
        };
        const teamShade = (team, idx, count) => {
            const base = C.TEAM_COLORS[team] || '#475569';
            const lightness = count < 2 ? 0.38 : 0.20 + idx / (count - 1) * 0.58;
            return mixHex(base, '#ffffff', lightness);
        };
        const polar = (cx, cy, r, angle) => ({ x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) });

        container.innerHTML = `<div style="grid-column:1/-1;color:var(--text-muted);font-size:.8rem;margin:2px 0 8px;">각 구단의 전체 누적 WAR에 따라 원 크기가 달라집니다. 원 안은 해당 구단에서 ${RULES.WAR.teamMinPlayerWar} WAR 이상을 기록한 선수 상위 ${RULES.WAR.teamContributorLimit}명의 기여 비중입니다.</div>` + visibleTeams.map(item => {
            const radius = 45 + Math.max(0, item.totalWar) / maxTeamWar * 29;
            const cx = 90, cy = 86;
            const sum = item.contributors.reduce((s, p) => s + p.war, 0);
            let angle = -Math.PI / 2;
            const slices = item.contributors.map((p, idx) => {
                const next = angle + (sum > 0 ? p.war / sum * Math.PI * 2 : 0);
                const start = polar(cx, cy, radius, angle);
                const end = polar(cx, cy, radius, next);
                const large = next - angle > Math.PI ? 1 : 0;
                const d = item.contributors.length === 1
                    ? ''
                    : `M ${cx} ${cy} L ${start.x} ${start.y} A ${radius} ${radius} 0 ${large} 1 ${end.x} ${end.y} Z`;
                const path = d || undefined;
                const html = path
                    ? `<path d="${path}" fill="${teamShade(item.team, idx, item.contributors.length)}" stroke="var(--surface-card)" stroke-width="1"><title>${U.escHTML(p.name)} · ${p.war.toFixed(1)} WAR</title></path>`
                    : `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${teamShade(item.team, idx, item.contributors.length)}"><title>${U.escHTML(p.name)} · ${p.war.toFixed(1)} WAR</title></circle>`;
                angle = next;
                return html;
            }).join('');
            const legend = item.contributors.map((p, idx) => `<div style="display:flex;justify-content:space-between;gap:6px;font-size:.7rem;"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${teamShade(item.team, idx, item.contributors.length)};margin-right:4px;"></i>${U.escHTML(p.name)} <span style="color:var(--text-muted);">${U.escHTML(p.position)}</span></span><b>${p.war.toFixed(1)}</b></div>`).join('') || `<div style="font-size:.72rem;color:var(--text-muted);">5 WAR 이상 기록 선수 없음</div>`;
            return `<div class="split-lb-card" style="min-width:0;text-align:center;border-top:3px solid ${C.TEAM_COLORS[item.team] || '#475569'};"><h4 style="color:${C.TEAM_COLORS[item.team] || '#475569'};">${U.escHTML(item.team)}</h4><svg viewBox="0 0 180 172" style="width:100%;max-width:210px;height:180px;"><circle cx="${cx}" cy="${cy}" r="${radius}" fill="${mixHex(C.TEAM_COLORS[item.team] || '#475569', '#ffffff', 0.9)}"/>${slices}<circle cx="${cx}" cy="${cy}" r="${Math.max(24, radius * .43)}" fill="var(--surface-card)" stroke="var(--border-color)"/><text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="9" fill="var(--text-muted)">팀 누적 WAR</text><text x="${cx}" y="${cy + 13}" text-anchor="middle" font-size="15" font-weight="800" fill="var(--text-dark)">${item.totalWar.toFixed(1)}</text></svg><div style="display:grid;gap:3px;text-align:left;max-width:240px;max-height:330px;overflow:auto;margin:0 auto;">${legend}</div></div>`;
        }).join('');
    }

    // ─── Acquisition Hub (Foreign / FA / AI Trade / My Trade / Offseason) ──
    function renderMarket(type) {
        const tbody = $(type === 'fa' ? 'fa-market-list' : 'foreign-market-list');
        if (!tbody) return;
        const pool = (S.marketPool && S.marketPool[type]) || [];
        const turnTeam = E.getMarketTurnTeam(type);
        const isMyFreeAgency = type === 'fa' && (Number(S.faMarketRound) || 0) >= 2 && !turnTeam;
        const isMyTurn = turnTeam === S.myTeamName || isMyFreeAgency;

        if (type === 'fa') {
            const faStage = $('fa-market-stage');
            if (faStage) faStage.style.display = S.phase === 'FA_MARKET' || (pool.length > 0 && !['OFFSEASON_READY', 'OFFSEASON'].includes(S.phase)) ? 'block' : 'none';
            const faTitle = $('fa-market-title');
            if (faTitle) faTitle.textContent = S.phase === 'FA_MARKET' ? '✍️ 자유계약 시장' : '📋 미계약 선수';
            const orderText = $('fa-order-text');
            if (orderText) {
                const q = S.faTurnQueue || [];
                const idxNow = S.marketTurnIdx.fa || 0;
                orderText.innerHTML = ['OFFSEASON_READY', 'OFFSEASON'].includes(S.phase)
                    ? '오프시즌 단계가 끝난 뒤 FA 시장이 열립니다.'
                    : S.phase !== 'FA_MARKET'
                    ? '정규시즌 중 플레이어 구단은 미계약 선수를 영입할 수 있습니다.'
                    : isMyFreeAgency
                    ? 'FA 1·2차 시장 종료 · 플레이어 구단 자유 영입 (AI 영입 종료)'
                    : q.length > 0
                    ? `FA ${S.faMarketRound || 1}차 시장 랜덤 순서: ` + q.map((t, i) =>
                        `<span class="fa-queue-chip ${i < idxNow ? 'done' : (t === turnTeam && i >= idxNow && i === q.findIndex((x, k) => k >= idxNow && x === turnTeam) ? 'current' : '')}">${U.escHTML(t)}</span>`
                    ).join('')
                    : ((Number(S.faMarketRound) || 0) === 0 ? 'FA 0차 집계 · 재계약 및 포스팅 처리 중' : 'FA 순서 준비 중');
            }
            if ($('fa-pass-btn')) {
                $('fa-pass-btn').style.display = S.phase === 'FA_MARKET' ? '' : 'none';
                $('fa-pass-btn').disabled = S.phase !== 'FA_MARKET' || !isMyTurn || !turnTeam;
            }
        } else {
            const orderText = $('foreign-order-text');
            if (orderText) {
                const q = S.foreignTurnQueue || [];
                const idxNow = S.marketTurnIdx.foreign || 0;
                orderText.innerHTML = q.length > 0
                    ? `용병 랜덤 2장 순서: ` + q.map((t, i) =>
                        `<span class="fa-queue-chip ${i < idxNow ? 'done' : (t === turnTeam && i >= idxNow && i === q.findIndex((x, k) => k >= idxNow && x === turnTeam) ? 'current' : '')}">${U.escHTML(t)}</span>`
                    ).join('')
                    : '용병 순서 준비 중';
            }
            if ($('foreign-pass-btn')) $('foreign-pass-btn').disabled = !isMyTurn || !turnTeam;
        }

        if (pool.length === 0) {
            tbody.innerHTML = `<tr><td colspan="9" style="padding:20px; color:var(--text-muted);">현재 시장에 나온 선수가 없습니다.</td></tr>`;
            return;
        }
        tbody.innerHTML = pool.map(p => `
            <tr class="player-row-clickable" ondblclick="BGM.UI.openPlayerBioModal('${p.id}')">
                <td><b>${U.escHTML(p.position)}</b></td>
                <td style="text-align:left;"><span class="player-name-link" onclick="BGM.UI.openPlayerBioModal('${p.id}')"><b>${U.escHTML(p.name)}${p.isReleased ? ' (방출)' : ''}</b></span>${CH.getPlayerBadgesHTML(p)}${p.retentionTeam ? `<span class="tag-badge tag-fa">보류:${U.escHTML(p.retentionTeam.split(' ')[0])}</span>` : ''}</td>
                <td>${p.age}세</td>
                <td>${CH.getGradeBadgeHTML(p.current)}</td>
                <td>${CH.getExpCellHTML(p)}</td>
                <td>${CH.getGradeBadgeHTML(p.potential)}</td>
                <td><b>${p.salary}억</b></td>
                <td><span class="contract-pill">${p.contractYears}년</span></td>
                <td>${type === 'fa'
                    ? `<div style="display:flex;gap:3px;justify-content:center;flex-wrap:wrap;">${E.getFaContractOptions(p).map(option => `<button class="btn btn-xs btn-success" ${S.phase !== 'FA_MARKET' || isMyTurn ? '' : 'disabled'} title="${U.escHTML(option.label)}" onclick="BGM.App.signMarketPlayer('fa','${p.id}',${option.years},${option.salary})">${option.years}년 · ${option.salary}억</button>`).join('')}</div>`
                    : `<button class="btn btn-xs btn-success" ${isMyTurn ? '' : 'disabled'} onclick="BGM.App.signMarketPlayer('foreign', '${p.id}')">영입</button>`}
                </td>
            </tr>
        `).join('');
    }

    function renderTradeBlock() {
        const container = $('trade-block-container');
        if (!container) return;
        const proposals = S.tradeProposalsMap[S.myTeamName] || [];
        if (proposals.length === 0) {
            container.innerHTML = `<div class="notice-box" style="text-align:center; padding:24px;">분기 종료 후 최대 4개 제안이 도착합니다. 2분기가 끝나면 1분기 제안은 새 제안으로 교체됩니다.</div>`;
            if ($('decline-all-trades-btn')) $('decline-all-trades-btn').disabled = true;
            return;
        }
        container.innerHTML = `<div class="card-grid">` + proposals.map(tr => {
            const givePlayers = Array.isArray(tr.givePlayers) && tr.givePlayers.length ? tr.givePlayers : [tr.give];
            const myRoster = S.allTeamRosters[S.myTeamName] || [];
            // 받는 선수도 우리 팀 선수단에 들어온다는 기준으로 현재 포지션 깊이를 보여줍니다.
            const receivedPositionDepth = {
                position: tr.receive.position,
                first: myRoster.filter(p => p.position === tr.receive.position && p.tier === 1).map(p => p.name),
                second: myRoster.filter(p => p.position === tr.receive.position && p.tier !== 1).map(p => p.name)
            };
            const givePlayerRows = givePlayers.map(p => `
                <div style="margin-top:5px;"><span class="player-name-link" onclick="BGM.UI.openPlayerBioModal('${p.id}')"><b>${U.escHTML(p.name)}</b></span> (${p.position}, ${p.age}세) ${CH.getGradeBadgeHTML(p.current)} / 잠재 ${CH.getGradeBadgeHTML(p.potential)}
                    ${renderTradeDepth((tr.giveDepth || []).find(d => d.playerId === p.id))}
                    <div><span class="contract-pill ${p.contractYears >= 3 ? 'long' : ''}">계약 ${p.contractYears}년</span> · <b>${p.salary}억</b></div>
                </div>
            `).join('');
            return `
            <div class="trade-card">
                <div class="trade-card-header">
                    <span>🤝 ${U.escHTML(tr.fromTeam)} 제안 · ${tr.quarter || 1}분기</span>
                    <span class="tag-badge ${tr.status === 'PENDING' ? 'tag-foreign' : tr.status === 'ACCEPTED' ? 'tag-legend' : 'tag-toxic'}">${tr.status === 'PENDING' ? '대기' : tr.status === 'ACCEPTED' ? '수락' : '거절'}</span>
                </div>
                <div class="trade-box">
                    <div style="font-size:0.72rem; color:var(--accent-red); font-weight:800;">보내는 선수 (가치 ${tr.giveVal})</div>
                    ${givePlayerRows}
                    ${givePlayers.length > 1 ? `<div style="margin-top:5px; color:var(--accent-red);">2대1 묶음 가치 20% 감액 적용</div>` : ''}
                </div>
                <div class="trade-box" style="background:var(--accent-blue-soft);">
                    <div style="font-size:0.72rem; color:var(--accent-blue); font-weight:800;">받는 선수 (가치 ${tr.receiveVal})</div>
                    <span class="player-name-link" onclick="BGM.UI.openPlayerBioModal('${tr.receive.id}')"><b>${U.escHTML(tr.receive.name)}</b></span> (${tr.receive.position}, ${tr.receive.age}세) ${CH.getGradeBadgeHTML(tr.receive.current)} / 잠재 ${CH.getGradeBadgeHTML(tr.receive.potential)}
                    ${renderTradeDepth(receivedPositionDepth)}
                    <div><span class="contract-pill ${tr.receive.contractYears >= 3 ? 'long' : ''}">계약 ${tr.receive.contractYears}년</span> · <b>${tr.receive.salary}억</b></div>
                </div>
                <div style="display:flex; gap:6px; justify-content:flex-end;">
                    <button class="btn btn-sm btn-success" ${tr.status === 'PENDING' ? '' : 'disabled'} onclick="BGM.App.acceptTrade('${tr.id}')">수락</button>
                    <button class="btn btn-sm btn-danger" ${tr.status === 'PENDING' ? '' : 'disabled'} onclick="BGM.App.declineTrade('${tr.id}')">거절</button>
                </div>
            </div>
        `;
        }).join('') + `</div>`;
        const hasPending = proposals.some(tr => tr.status === 'PENDING');
        if ($('decline-all-trades-btn')) $('decline-all-trades-btn').disabled = !hasPending;
        if (!hasPending && ['TRADE_1', 'TRADE_2'].includes(S.phase) && S.currentTab === 'acquire' && S.currentAcqSubTab === 'aiTrade') {
            root.BGM.App?.switchTab('season');
        }
    }

    function renderTradeDepth(depth) {
        if (!depth) return '';
        const list = names => names?.length ? names.slice(0, 4).map(U.escHTML).join(', ') + (names.length > 4 ? ` 외 ${names.length - 4}명` : '') : '없음';
        return `<div style="margin-top:3px;font-size:.7rem;color:var(--text-muted);">우리 팀 ${U.escHTML(depth.position)} 뎁스 · 1군 ${depth.first?.length || 0}명 (${list(depth.first)}) · 2군 ${depth.second?.length || 0}명 (${list(depth.second)})</div>`;
    }

    function renderMyTradeBlock() {
        const badge = $('my-trade-status-badge');
        const used = !!S.directTradeUsedMap[S.myTeamName];
        if (badge) {
            badge.innerHTML = used
                ? `<span class="tag-badge tag-toxic" style="font-size:0.78rem; padding:4px 10px;">올해 사용 완료 (1/1)</span>`
                : `<span class="tag-badge tag-legend" style="font-size:0.78rem; padding:4px 10px;">올해 사용 가능 (0/1)</span>`;
        }

        const listEl = $('my-trade-roster-list');
        if (listEl) {
            const roster = E.getMyRoster().filter(p =>
                E.isTradeable(p) && (S.myTradePosFilter === 'ALL' || p.position === S.myTradePosFilter)
            ).sort((a, b) => E.calculateTradeValue(b) - E.calculateTradeValue(a));

            listEl.innerHTML = roster.map(p => `
                <tr class="player-row-clickable ${S.selectedMyTradePlayerId === p.id ? 'selected-row' : ''}" onclick="BGM.App.selectMyTradePlayer('${p.id}')">
                    <td>${S.selectedMyTradePlayerId === p.id ? '✅' : '○'}</td>
                    <td>${U.escHTML(p.position)}</td>
                    <td style="text-align:left;"><b>${U.escHTML(p.name)}</b></td>
                    <td>${p.age}</td>
                    <td>${CH.getGradeBadgeHTML(p.current)}</td>
                    <td>${CH.getGradeBadgeHTML(p.potential)}</td>
                    <td><span class="contract-pill ${p.contractYears >= 3 ? 'long' : ''}">${p.contractYears}년</span></td>
                    <td>${p.salary}억</td>
                    <td><b>${E.calculateTradeValue(p)}</b></td>
                </tr>
            `).join('') || `<tr><td colspan="9" style="padding:18px; color:var(--text-muted);">트레이드 가능한 선수가 없습니다.</td></tr>`;
        }

        const offersBox = $('trade-block-offers-container');
        const banner = $('my-trade-selected-banner');
        if (!offersBox) return;

        const sel = E.getMyRoster().find(p => p.id === S.selectedMyTradePlayerId);
        if (!sel) {
            if (banner) banner.style.display = 'none';
            offersBox.innerHTML = `<div class="notice-box" style="text-align:center; padding:30px;">👈 왼쪽에서 내놓을 선수를 선택하면 AI 구단 오퍼가 도착합니다. (다른 플레이어 구단 제외)</div>`;
            return;
        }
        if (banner) {
            banner.style.display = 'block';
            $('my-trade-selected-info').innerHTML = `선택: <b>${U.escHTML(sel.name)}</b> (${sel.position}, ${sel.age}세) 능력 ${CH.getGradeBadgeHTML(sel.current)} 잠재 ${CH.getGradeBadgeHTML(sel.potential)} · <span class="contract-pill ${sel.contractYears >= 3 ? 'long' : ''}">계약 ${sel.contractYears}년</span> · 가치 <b>${E.calculateTradeValue(sel)}</b>`;
        }

        const offers = S.currentTradeBlockOffers || [];
        offersBox.innerHTML = offers.map((o, idx) => `
            <div class="trade-card compact">
                <div class="trade-card-header" style="padding-bottom:4px; font-size:0.84rem;">
                    <span>🏢 ${U.escHTML(o.team)} <small style="color:${o.fairness >= 95 ? 'var(--accent-green)' : 'var(--accent-gold)'};">(${o.totalValue} / ${o.fairness}%)</small></span>
                    <button class="btn btn-xs btn-success" ${used ? 'disabled' : ''} onclick="BGM.App.acceptTradeBlockOffer(${idx})">체결</button>
                </div>
                <div>
                    ${o.players.map(p => `
                        <div class="offer-player-line">
                            <span><span class="player-name-link" onclick="BGM.UI.openPlayerBioModal('${p.id}')">${U.escHTML(p.name)}</span> (${p.position}, ${p.age}세)</span>
                            <span style="display:flex; gap:4px; align-items:center; white-space:nowrap;">
                                ${CH.getGradeBadgeHTML(p.current)}
                                <small style="color:var(--text-muted);">잠</small>${CH.getGradeBadgeHTML(p.potential)}
                                <b>${p.salary}억</b>
                                <span class="contract-pill ${p.contractYears >= 3 ? 'long' : ''}">${p.contractYears}년</span>
                            </span>
                        </div>
                    `).join('')}
                </div>
            </div>
        `).join('');
    }

    function renderOffseason() {
        if (S.phase === 'FA_MARKET' && S.currentTab === 'acquire' && S.currentAcqSubTab !== 'offseason' && root.BGM.App?.switchAcqSubTab) {
            root.BGM.App.switchAcqSubTab('offseason');
            return;
        }
        const offseasonWorkStage = $('offseason-work-stage');
        if (offseasonWorkStage) offseasonWorkStage.style.display = S.phase === 'FA_MARKET' ? 'none' : 'block';
        const stage = S.offseasonStage || 'DRAFT';
        [['offseason-draft-stage', 'DRAFT'], ['offseason-resign-stage', 'RESIGN'], ['offseason-posting-stage', 'POSTING']].forEach(([id, value]) => {
            const el = $(id); if (el) el.style.display = stage === value ? 'block' : 'none';
        });
        const progressStatus = $('offseason-progress-status');
        const progressButton = $('advance-fa-market-btn');
        if (progressButton) progressButton.disabled = !S.isHost || S.phase !== 'OFFSEASON';
        if (progressButton) progressButton.textContent = stage === 'POSTING' ? 'FA 시장으로 진행' : `${stage === 'DRAFT' ? '재계약 단계로' : '포스팅 단계로'} 이동`;
        if (progressStatus) {
            const unresolvedResigns = (S.resignCandidatesMap[S.myTeamName] || []).filter(c => !c.decided).length;
            const unresolvedPosting = (S.postingCandidatesMap[S.myTeamName] || []).length;
            const currentDraftTeam = E.getCurrentDraftTurnTeam();
            const draftPicks = S.draftPicksCountMap[S.myTeamName] || 0;
            progressStatus.textContent = S.phase === 'FA_MARKET'
                ? 'FA 1차 시장이 열렸습니다.'
                : `${stage === 'DRAFT' ? '1/3 신인 드래프트' : stage === 'RESIGN' ? '2/3 재계약' : '3/3 MLB 포스팅'} · ${stage === 'DRAFT' ? `잔여 후보 ${S.draftPool.length}명${currentDraftTeam ? ` · 다음 ${currentDraftTeam}` : ''}` : stage === 'RESIGN' ? `내 미결정 재계약 ${unresolvedResigns}명` : `내 포스팅 요청 ${unresolvedPosting}명`}`;
        }
        const postBox = $('posting-requests-container');
        const cands = S.postingCandidatesMap[S.myTeamName] || [];
        if (postBox) {
            postBox.innerHTML = cands.length === 0
                ? `<div class="notice-box">현재 해외 포스팅 요청 선수가 없습니다.</div>`
                : cands.map(p => `
                    <div class="trade-card" style="margin-bottom:8px; flex-direction:row; justify-content:space-between; align-items:center; flex-wrap:wrap;">
                        <div><span class="player-name-link" onclick="BGM.UI.openPlayerBioModal('${p.id}')"><b>✈️ ${U.escHTML(p.name)}</b></span> (${p.position}, ${p.age}세) ${CH.getGradeBadgeHTML(p.current)} ${CH.getExpCellHTML(p)}</div>
                        <div style="display:flex; gap:6px;">
                            <button class="btn btn-sm btn-success" ${S.phase === 'OFFSEASON' && stage === 'POSTING' ? '' : 'disabled'} onclick="BGM.App.handlePosting('${p.id}', true)">승인</button>
                            <button class="btn btn-sm btn-danger" ${S.phase === 'OFFSEASON' && stage === 'POSTING' ? '' : 'disabled'} onclick="BGM.App.handlePosting('${p.id}', false)">거절</button>
                        </div>
                    </div>
                `).join('');
        }
        const resignBody = $('resign-list');
        if (resignBody) {
            const list = S.resignCandidatesMap[S.myTeamName] || [];
            resignBody.innerHTML = list.length === 0
                ? `<tr><td colspan="6" style="padding:18px; color:var(--text-muted);">만료 예정 선수가 없습니다.</td></tr>`
                : list.map(c => {
                    // 예전 세이브에 5~6개 옵션이 남아 있어도 화면에는 대표 3개만 노출합니다.
                    const optionIndices = c.options.length <= 3
                        ? c.options.map((_, idx) => idx)
                        : [0, Math.floor((c.options.length - 1) / 2), c.options.length - 1];
                    const visibleOptions = [...new Set(optionIndices)].map(idx => ({ ...c.options[idx], sourceIndex: idx }));
                    return `
                    <tr>
                        <td>${U.escHTML(c.position)}</td>
                        <td><span class="player-name-link" onclick="BGM.UI.openPlayerBioModal('${c.playerId}')"><b>${U.escHTML(c.name)}</b></span> <span class="exp-pill exp-lv-mid">${CH.getExpRoleLabel(c.expLevel || 1)}</span>
                            ${c.isStar ? '<span class="tag-badge star-awakened-badge">⭐ 스타</span>' : ''}
                            ${c.isHomegrown ? '<span class="tag-badge tag-legend">성골</span>' : ''}
                            ${c.isMLBReturn ? '<span class="tag-badge tag-mlb">MLB 복귀</span>' : ''}
                            ${c.isRookieContract ? '<span class="tag-badge tag-fa">7년 신인계약 만료</span>' : ''}
                            <div style="font-size:.72rem;color:var(--text-muted);margin-top:3px;">현재 연봉 ${Number(c.salary) || 0}억 · 선택지 ${c.age >= 33 ? '1·3·5년' : '3·4·6년'}</div>
                            <div style="font-size:.7rem;color:var(--text-muted);margin-top:3px;">동포지션 뎁스 · 1군 ${(c.positionDepth?.first || []).length}명: ${(c.positionDepth?.first || []).slice(0, 3).map(U.escHTML).join(', ') || '없음'} · 2군 ${(c.positionDepth?.second || []).length}명: ${(c.positionDepth?.second || []).slice(0, 3).map(U.escHTML).join(', ') || '없음'}</div>
                        </td>
                        <td>${Number.isFinite(Number(c.age)) ? Number(c.age) : ((S.allTeamRosters[S.myTeamName] || []).find(p => p.id === c.playerId)?.age ?? '—')}세</td>
                        <td>${CH.getGradeBadgeHTML(c.current)}</td>
                        <td>${CH.getGradeBadgeHTML(c.potential)}</td>
                        <td>
                            ${c.decided ? `<span style="color:var(--text-muted); font-weight:700;">처리 완료</span>` : `
                                <div style="display:flex; gap:4px; justify-content:center; flex-wrap:wrap;">
                                    ${visibleOptions.map(opt => `<button class="btn btn-xs btn-success" ${S.phase === 'OFFSEASON' && stage === 'RESIGN' ? '' : 'disabled'} title="총액 ${U.round1(opt.salary * opt.years)}억" onclick="BGM.App.handleResign('${c.playerId}', ${opt.sourceIndex}, true)">${opt.years}년 · ${opt.salary}억</button>`).join('')}
                                    <button class="btn btn-xs btn-danger" ${S.phase === 'OFFSEASON' && stage === 'RESIGN' ? '' : 'disabled'} onclick="BGM.App.handleResign('${c.playerId}', 0, false)">방출</button>
                                </div>
                            `}
                        </td>
                    </tr>
                `;
                }).join('');
        }

        const turnTeam = E.getCurrentDraftTurnTeam();
        const isMyTurn = !turnTeam || turnTeam === S.myTeamName;
        if ($('draft-picks-status')) {
            $('draft-picks-status').innerHTML = `현재 지명 차례: <b>${turnTeam ? U.escHTML(turnTeam) : '드래프트 종료'}</b> | 내 지명: <b>${S.draftPicksCountMap[S.myTeamName] || 0}/4</b>`;
        }
        const draftPassButton = $('draft-pass-btn');
        if (draftPassButton) draftPassButton.disabled = !S.isHost || S.phase !== 'OFFSEASON' || stage !== 'DRAFT' || turnTeam !== S.myTeamName;


        const draftBody = $('draft-list');
        if (draftBody) {
            const positionFilter = $('draft-position-filter');
            const sortField = $('draft-sort-field');
            const sortOrder = $('draft-sort-order');
            if (positionFilter) positionFilter.value = S.draftPositionFilter || 'ALL';
            if (sortField) sortField.value = S.draftSortField || 'position';
            if (sortOrder) sortOrder.textContent = S.draftSortOrder === 'desc' ? '내림차순 ↓' : '오름차순 ↑';
            const positions = { 선발: 0, 불펜: 1, 포수: 2, 내야수: 3, 외야수: 4 };
            const getSortValue = p => S.draftSortField === 'position' ? (positions[p.position] ?? 99) : Number(p[S.draftSortField]) || 0;
            const direction = S.draftSortOrder === 'desc' ? -1 : 1;
            const draftPlayers = S.draftPool
                .filter(p => !S.draftPositionFilter || S.draftPositionFilter === 'ALL' || p.position === S.draftPositionFilter)
                .slice()
                .sort((a, b) => (getSortValue(a) - getSortValue(b)) * direction || a.name.localeCompare(b.name, 'ko'));
            draftBody.innerHTML = S.draftPool.length === 0
                ? `<tr><td colspan="7" style="padding:18px; color:var(--text-muted);">오프시즌 진입 시 신인 드래프트 풀이 생성됩니다.</td></tr>`
                : draftPlayers.map(p => `
                    <tr class="player-row-clickable" ondblclick="BGM.UI.openPlayerBioModal('${p.id}')">
                        <td>${U.escHTML(p.position)}</td>
                        <td style="text-align:left;"><span class="player-name-link" onclick="BGM.UI.openPlayerBioModal('${p.id}')"><b>${U.escHTML(p.name)}</b></span>${CH.getPlayerBadgesHTML(p)}${p.retentionTeam ? `<span class="tag-badge tag-fa">보류:${U.escHTML(p.retentionTeam.split(' ')[0])}</span>` : ''}</td>
                        <td>${p.age}세</td>
                        <td>${CH.getGradeBadgeHTML(p.current)}</td>
                        <td>${CH.getGradeBadgeHTML(p.potential)}</td>
                        <td>${p.salary}억</td>
                        <td><button class="btn btn-xs btn-success" ${isMyTurn && S.phase === 'OFFSEASON' && stage === 'DRAFT' ? '' : 'disabled'} onclick="BGM.App.pickDraft('${p.id}')">지명</button></td>
                    </tr>
                `).join('');
            if (S.draftPool.length > 0 && draftPlayers.length === 0) draftBody.innerHTML = `<tr><td colspan="7" style="padding:18px; color:var(--text-muted);">선택한 포지션의 후보가 없습니다.</td></tr>`;
        }
    }

    // ─── History Tab (Seasons / Awards / Stats / HOF) ──────────
    function renderHistory() {
        const map = {
            seasons: 'history-seasons-view',
            awards: 'history-awards-view',
            stats: 'history-stats-view',
            hof: 'history-hof-view'
        };
        Object.entries(map).forEach(([k, id]) => {
            const el = $(id);
            if (el) el.style.display = S.historySubTab === k ? 'block' : 'none';
            const btn = $(`hist-btn-${k}`);
            if (btn) btn.classList.toggle('active', S.historySubTab === k);
        });

        // Seasons
        const sCont = $('history-seasons-container');
        if (sCont) {
            if (S.seasonHistory.length === 0) {
                sCont.innerHTML = `<div class="notice-box" style="text-align:center; padding:24px;">아직 완료된 시즌 기록이 없습니다.</div>`;
            } else {
                const byYear = {};
                S.seasonHistory.forEach(h => { (byYear[h.year] = byYear[h.year] || []).push(h); });
                sCont.innerHTML = Object.keys(byYear).sort((a, b) => Number(b) - Number(a)).map(yr => {
                    const list = byYear[yr].sort((a, b) => a.rankNum - b.rankNum);
                    return `
                        <div class="season-history-card">
                            <h3 style="margin-bottom:8px;">🏆 ${yr}년 시즌 결과</h3>
                            <div class="table-responsive">
                                <table>
                                    <thead><tr><th>순위</th><th>구단</th><th>담당</th><th>전력</th><th>전적</th><th>비고</th></tr></thead>
                                    <tbody>
                                        ${list.map(r => `
                                            <tr class="${r.isWinner ? 'my-team-row' : ''}">
                                                <td><b>${r.rankNum}위</b></td>
                                                <td><b>${U.escHTML(r.teamName)}</b></td>
                                                <td>${U.escHTML(r.gmName)}</td>
                                                <td>${CH.getGradeBadgeHTML(r.power)}</td>
                                                <td>${r.wins != null ? `${r.wins}승 ${r.losses}패 ${r.draws || 0}무` : '-'}</td>
                                                <td>${U.escHTML(r.rankText)}</td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }

        // Awards (MVP / ROY / Golden Gloves)
        const aCont = $('history-awards-container');
        if (aCont) {
            const list = S.awardsHistory || [];
            aCont.innerHTML = list.length === 0
                ? `<div class="notice-box" style="text-align:center; padding:24px;">아직 시상 기록이 없습니다. 한국시리즈 종료 시 자동으로 MVP · 신인왕 · 골든글러브가 기록됩니다.</div>`
                : list.map(a => `
                    <div class="awards-card">
                        <h3 style="margin-bottom:10px;">🏅 ${a.year}년 KBO 시상식</h3>
                        ${a.playoffs ? `<div class="award-pill-card" style="margin-bottom:12px;background:linear-gradient(120deg,var(--accent-gold-soft),var(--surface-card));"><div style="font-weight:900;font-size:1.05rem;color:var(--accent-gold);">🏆 한국시리즈 우승 · ${U.escHTML(a.playoffs.champion || '-')}</div><div>준우승 · ${U.escHTML(a.playoffs.runnerUp || '-')}</div><div style="margin-top:6px;font-size:.78rem;color:var(--text-muted);">플레이오프 ${U.escHTML(a.playoffs.playoffWinner || '-')} · 준플레이오프 ${U.escHTML(a.playoffs.semiWinner || '-')} · 와일드카드 ${U.escHTML(a.playoffs.wildCardWinner || '-')}</div></div>` : ''}
                        <div style="text-align:center;font-size:1.15rem;font-weight:900;margin:10px 0 6px;">✨ 정규시즌 시상 발표 ✨</div>
                        <div class="award-highlight-grid">
                            <div class="award-pill-card">
                                <div style="font-size:0.74rem; font-weight:800; color:var(--accent-gold);">🏆 정규시즌 MVP</div>
                                <div style="font-size:1rem; font-weight:800; margin-top:2px;">${a.mvp ? `${U.escHTML(a.mvp.name)} <small>(${U.escHTML(a.mvp.team)})</small>` : '-'}</div>
                                ${a.mvp ? `<div style="font-size:0.76rem;">${a.mvp.position} · WAR <b>${a.mvp.war.toFixed(1)}</b> · ${CH.getExpRoleLabel(a.mvp.expLevel)}</div>` : ''}
                            </div>
                            <div class="award-pill-card" style="background:var(--accent-blue-soft);">
                                <div style="font-size:0.74rem; font-weight:800; color:var(--accent-blue);">🌟 신인왕</div>
                                <div style="font-size:1rem; font-weight:800; margin-top:2px;">${a.roy ? `${U.escHTML(a.roy.name)} <small>(${U.escHTML(a.roy.team)})</small>` : '해당 없음'}</div>
                                ${a.roy ? `<div style="font-size:0.76rem;">${a.roy.position} · WAR <b>${a.roy.war.toFixed(1)}</b> · ${CH.getExpRoleLabel(a.roy.expLevel)}</div>` : ''}
                            </div>
                        </div>
                        <div style="font-size:0.8rem; font-weight:800; margin-bottom:6px;">🧤 골든글러브</div>
                        <div class="gg-grid">
                            ${(a.goldenGloves || []).map(g => `
                                <div class="gg-item">
                                    <span style="color:var(--accent-gold); font-weight:800;">${U.escHTML(g.position)}</span> · <b>${U.escHTML(g.name)}</b><br>
                                    <span style="color:var(--text-muted); font-size:0.72rem;">${U.escHTML(g.team)} · WAR ${g.war.toFixed(1)}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                `).join('');
        }

        // Team Stats
        const stBody = $('history-stats-list');
        if (stBody) {
            const stats = C.KBO_TEAMS.map(t => {
                const recs = S.seasonHistory.filter(h => h.teamName === t);
                if (recs.length === 0) return { team: t, gm: '-', seasons: 0, wins: 0, runners: 0, avgRank: 99 };
                return {
                    team: t,
                    gm: recs[recs.length - 1].gmName,
                    seasons: recs.length,
                    wins: recs.filter(r => r.isWinner).length,
                    runners: recs.filter(r => r.isRunnerUp).length,
                    avgRank: recs.reduce((s, r) => s + r.rankNum, 0) / recs.length
                };
            }).sort((a, b) => (b.wins - a.wins) || (a.avgRank - b.avgRank));
            stBody.innerHTML = stats.map(s => `
                <tr>
                    <td><b>${U.escHTML(s.team)}</b></td>
                    <td>${U.escHTML(s.gm)}</td>
                    <td>${s.seasons}</td>
                    <td><b>${s.wins}회</b></td>
                    <td>${s.runners}회</td>
                    <td>${s.seasons > 0 ? `${s.avgRank.toFixed(2)}위` : '-'}</td>
                </tr>
            `).join('');
        }

        // HOF / Legacy (growthBonus REMOVED as requested!)
        const legBox = $('hof-legacy-bonuses-box');
        if (legBox) {
            const lb = E.getTeamLegacyBonuses(S.myTeamName);
            legBox.innerHTML = `🏛️ <b>${U.escHTML(S.myTeamName)} 구단 레거시 특전</b><br>🥇 영구결번 ${lb.retiredCount}명 × 매 시즌 3 EXP · 각성 +1.5%씩<br>🏛️ 명예의 전당 ${lb.hofCount}명 × 매 시즌 6 EXP · 각성 +0.5%씩<br>✈️ MLB 진출 ${lb.mlbCount}명 × 매 시즌 9 EXP · 각성 +2%씩<br>매 시즌 단장 EXP <b>+${lb.expBonus}</b> · 구단 각성 보너스 <b>+${Math.min(35, Math.round(lb.starAwakeningChance * 100))}%</b> (상한 35%)`;
        }
        const retired = [], hof = [], mlb = [];
        C.KBO_TEAMS.filter(t => t === S.myTeamName).forEach(t => {
            const d = S.teamHallOfFameMap[t];
            if (!d) return;
            (d.retiredNumbers || []).forEach(x => retired.push({ ...x, team: t }));
            (d.hallOfFame || []).forEach(x => hof.push({ ...x, team: t }));
            (d.mlbAlumni || []).forEach(x => mlb.push({ ...x, team: t }));
        });
        const renderCards = (id, arr, cls, emptyText) => {
            const el = $(id);
            if (!el) return;
            el.innerHTML = arr.length === 0
                ? `<div style="color:var(--text-muted); font-size:0.82rem;">${emptyText}</div>`
                : arr.map(x => {
                    const careerRecord = (S.war50Leaderboard || []).find(p => p.id === x.id) || (S.teamCareerWarRecords || []).find(p => p.id === x.id);
                    const careerWar = Number(x.careerWar ?? careerRecord?.warCareer ?? x.teamWar) || 0;
                    return `
                    <div class="hof-card ${cls}">
                        <div class="hof-ribbon">${cls === 'retired' ? '🏅 영구결번 레전드' : cls === 'hall' ? '🏛️ 구단 명예의 전당' : '🌎 메이저리그 진출'}</div>
                        <div class="hof-player-name">${U.escHTML(x.name)}</div>
                        <div class="hof-meta">${U.escHTML(x.position)} · ${U.escHTML(x.team)}${x.isLegend ? ' · ⭐ 스타 선수' : ''}</div>
                        <div class="hof-achievement">${x.teamWar != null ? `통산 WAR <b>${careerWar.toFixed(1)}</b> · ${U.escHTML(x.team)} 기여 WAR ${Number(x.teamWar).toFixed(1)}` : `진출 구단 <b>${U.escHTML(x.club || 'MLB')}</b>`}<span>${x.year} 시즌 기록</span></div>
                        <div class="hof-exp-reward">매 시즌 단장 EXP +${cls === 'retired' ? 3 : cls === 'hall' ? 6 : 9}</div>
                    </div>
                `;
                }).join('');
        };
        renderCards('hof-retired-list', retired, 'retired', '아직 영구결번 선수가 없습니다. (팀 누적 WAR 100+)');
        renderCards('hof-hall-list', hof, 'hall', '아직 명예의 전당 헌액 선수가 없습니다. (팀 누적 WAR 50+)');
        renderCards('hof-mlb-list', mlb, 'mlb', '아직 MLB 진출 선수가 없습니다.');
    }

    function openPlayerBioModal(playerId) {
        const found = E.findPlayerById(playerId);
        if (!found) return;
        const p = found.player;
        const info = U.getExpInfo(p.exp);
        $('bio-header-title').innerHTML = `📜 <b>${U.escHTML(p.name)}</b> 상세 리포트`;

        const teamHistoryHTML = (p.teamHistory || []).map(h =>
            `${h.startYear}${h.endYear !== h.startYear ? `~${h.endYear}` : ''} ${U.escHTML(h.team)}`
        ).join(' → ') || '기록 없음';
        const overseasHistoryHTML = (p.overseasHistory || []).map(h => {
            const startYear = Number(h.startYear) || 0;
            const endYear = Number(h.endYear) || startYear;
            const period = h.active ? `${startYear}~현재` : (endYear === startYear ? `${startYear}` : `${startYear}~${endYear}`);
            const seasons = Math.max(1, endYear - startYear + 1);
            return `${U.escHTML(h.club || '해외 구단')} (${period}, ${seasons}시즌)`;
        }).join(' → ') || '해외 소속 기록 없음';
        const teamWarMap = p.teamWarMap || {};
        const teamNames = [...new Set([...Object.keys(teamWarMap), ...(p.teamHistory || []).map(h => h.team)])].filter(Boolean);
        teamNames.sort((a, b) => (Number(teamWarMap[b]) || 0) - (Number(teamWarMap[a]) || 0));
        const teamWarRows = teamNames.map(team => {
            const spans = (p.teamHistory || []).filter(h => h.team === team).map(h => {
                const startQ = Number(h.startQuarter) || 1;
                const endQ = Number(h.endQuarter) || 4;
                const start = `${h.startYear}년 Q${startQ}`;
                const end = `${h.endYear}년 Q${endQ}`;
                const quarters = Math.max(1, ((Number(h.endYear) || Number(h.startYear) || 0) - (Number(h.startYear) || 0)) * 4 + endQ - startQ + 1);
                return `${start}~${end} (${quarters}분기)`;
            });
            return `<tr><td>${U.escHTML(team)}</td><td><b>${(Number(teamWarMap[team]) || 0).toFixed(1)}</b></td><td>${spans.join('<br>') || '기간 기록 없음'}</td></tr>`;
        });
        const teamWarHistoryHTML = teamWarRows.length
            ? `<div class="table-responsive"><table style="min-width:420px;"><thead><tr><th>구단</th><th>구단 WAR</th><th>소속 기간</th></tr></thead><tbody>${teamWarRows.join('')}</tbody></table></div>`
            : `<div style="font-size:.76rem;color:var(--text-muted);">구단별 WAR 기록이 없습니다.</div>`;

        const champsHTML = (p.championships || []).length > 0
            ? (p.championships || []).map(c => `<span class="tag-badge tag-legend">🏆 ${U.escHTML(c)}</span>`).join(' ')
            : '아직 우승 경력 없음';

        const recentGrowth = (p.growthHistory || []).slice(-5).reverse().map(g =>
            `<div style="font-size:0.76rem; padding:3px 0; border-bottom:1px dashed var(--border-color);">${g.year} Q${g.qNum}: ${U.valToGrade(g.oldCurr)} → <b>${U.valToGrade(g.newCurr)}</b> <span style="color:var(--text-muted);">(${U.escHTML(g.reason)})</span></div>`
        ).join('') || `<div style="font-size:0.76rem; color:var(--text-muted);">기량 변동 기록이 없습니다.</div>`;

        const gap = Math.max(0, (Number(p.potential) || 0) - (Number(p.current) || 0));
        const expLevel = U.getExpInfo(p.exp).level;
        const debugTeam = C.KBO_TEAMS.includes(found.team) ? found.team : '';
        const debugCap = debugTeam ? E.getEffectiveCap(debugTeam) : 0;
        const debugSalary = debugTeam ? (S.allTeamRosters[debugTeam] || []).reduce((sum, player) => sum + (Number(player.salary) || 0), 0) : 0;
        const debugLegacyGrowth = debugTeam ? (E.getTeamLegacyBonuses(debugTeam).growthBonus || 0) : 0;
        const growthBuff = debugTeam && debugCap > 0 ? debugLegacyGrowth + Math.min(RULES.GROWTH.capRoomBonusMax, Math.max(0, debugCap - debugSalary) / debugCap * RULES.GROWTH.capRoomBonusAtFullCap) : 0;
        let growthChance = 0;
        if (p.age <= 24 && gap > 0) growthChance = Math.min(0.82, 0.58 + gap * 0.065 + (p.isLegend ? 0.1 : 0) + growthBuff + (p.isStarAwakened ? 0.2 : 0)) / 3;
        else if (p.age >= 25 && gap >= 2 && p.age >= 26) growthChance = (p.age >= 40 ? 0.03 : p.age >= 35 ? Math.max(0.05, 0.13 - (p.age - 35) * 0.02) : 0.13) * (p.isStarAwakened ? 1.35 : 1);
        else if (p.age >= 25 && gap > 0) growthChance = ((0.18 + gap * 0.035 + (p.isLegend ? 0.08 : 0) + growthBuff + (p.isStarAwakened ? 0.2 : 0)) / 3) * (p.age >= 35 ? Math.max(0.25, 1 - (p.age - 35) * 0.12) : 1);
        const form = Number(p.form) || 0;
        const recoveryChance = Math.min(0.32, 0.12 + Math.max(0, expLevel - 1) * 0.018);
        const formChangeChance = form === 0 ? 0.16 : recoveryChance + (1 - recoveryChance) * 0.16;
        const debugInfoHTML = S.debugMode ? `<div class="bio-card-section debug-player-info"><b>🛠️ 디버그 정보</b><div>현재 ${U.valToGrade(p.current)} (${p.current}) · 잠재 ${U.valToGrade(p.potential)} (${p.potential}) · 노련함 포함 ${U.getEffectiveRating(p).toFixed(2)}</div><div>분기 성장 확률 ${Math.round(growthChance * 100)}% · 성장 가능 차이 ${gap}</div><div>폼 ${form >= 0 ? '+' : ''}${form.toFixed(1)} (범위 -2.0~+1.0) · 분기 폼 변동 확률 ${Math.round(formChangeChance * 100)}%</div><div>폼 회복 확률 ${form === 0 ? '현재 중립' : `${Math.round(recoveryChance * 100)}%`} · 경험치 Lv.${expLevel}</div></div>` : '';

        $('bio-pip-body').innerHTML = `
            ${debugInfoHTML}
            <div class="bio-card-section" style="background:var(--accent-blue-soft);">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <div>
                        <b style="font-size:1.1rem;">${U.escHTML(p.name)}</b> ${CH.getPlayerBadgesHTML(p, found.team)}
                        ${found.team === S.myTeamName ? `<button class="btn btn-xs btn-outline" style="margin-left:6px;" onclick="BGM.App.renamePlayer('${p.id}')">✏️ 이름 변경</button>` : ''}
                        <div style="font-size:0.79rem; color:var(--text-muted); margin-top:3px;">
                            ${U.escHTML(p.position)} | ${p.age}세 | 연봉 <b>${p.salary}억</b> | <span class="contract-pill ${p.contractYears >= 3 ? 'long' : ''}">계약 ${p.contractYears}년</span> | 근속 ${p.teamTenure || 1}년
                        </div>
                    </div>
                    <div style="display:flex; gap:10px; align-items:center;">
                        <div style="text-align:center;"><div style="font-size:0.68rem; color:var(--text-muted);">능력치</div>${CH.getGradeBadgeHTML(p.current)}</div>
                        <div style="text-align:center;"><div style="font-size:0.68rem; color:var(--text-muted);">잠재력</div>${p.scoutPotMin != null && !found.team ? CH.getScoutRangeBadgeHTML(p) : CH.getGradeBadgeHTML(p.potential)}</div>
                    </div>
                </div>
            </div>
            <div class="bio-card-section" style="background:var(--accent-gold-soft);">
                <div class="bio-card-title">
                    <span>⭐ 경험치(EXP) & 노련함</span>
                    <span style="color:var(--accent-gold);">${CH.getExpRoleLabel(info.level)} 노련함 (+${info.bonus.toFixed(2)})</span>
                </div>
                <div style="height:8px; background:var(--border-color); border-radius:999px; overflow:hidden; margin-bottom:5px;">
                    <div style="height:100%; width:${info.progressPct}%; background:linear-gradient(90deg, #f59e0b, #ea580c);"></div>
                </div>
                <div style="font-size:0.76rem;">누적 경험치: <b>${info.exp}</b></div>
            </div>
            <div class="bio-card-section">
                <div class="bio-card-title">
                    <span>📊 연도별 WAR</span>
                    <span>시즌 <b>${(p.warSeason || 0).toFixed(1)}</b> · 통산 <b>${(p.warCareer || 0).toFixed(1)}</b></span>
                </div>
                ${CH.renderWARChartSVG(p)}
            </div>
            <div class="bio-card-section">
                <div class="bio-card-title"><span>🏟️ 구단별 WAR & 소속 기간</span></div>
                ${teamWarHistoryHTML}
            </div>
            <div class="bio-card-section">
                <div class="bio-card-title"><span>📜 소속 이력 & 우승 경력</span></div>
                <div style="font-size:0.79rem; margin-bottom:4px;"><b>구단:</b> ${teamHistoryHTML}</div>
                <div style="font-size:0.79rem; margin-bottom:4px;"><b>미국 구단:</b> ${overseasHistoryHTML}</div>
                <div style="font-size:0.79rem;"><b>우승:</b> ${champsHTML}</div>
            </div>
            <div class="bio-card-section">
                <div class="bio-card-title"><span>⚡ 최근 성장/에이징 기록</span></div>
                ${recentGrowth}
            </div>
        `;
        $('player-bio-pip').style.display = 'flex';
    }

    function openTeamCapModal(teamName) {
        const roster = S.allTeamRosters[teamName] || [];
        const salary = roster.reduce((sum, player) => sum + (Number(player.salary) || 0), 0);
        const cap = E.getEffectiveCap(teamName);
        const remaining = U.round1(cap - salary);
        const deadCap = Number(S.teamDeadCapMap[teamName]) || 0;
        $('team-cap-title').textContent = `${teamName} · 샐러리캡`;
        $('team-cap-content').innerHTML = `<div class="team-cap-summary"><b>선수단 연봉</b><strong>${U.round1(salary)}억 / ${cap}억</strong><span>${remaining >= 0 ? `잔여 ${remaining}억` : `초과 ${Math.abs(remaining)}억`}</span></div><div class="team-cap-details"><div>선수단 ${roster.length}명 · 1군 ${roster.filter(p => p.tier === 1).length}명</div><div>외국인 연봉 ${U.round1(roster.filter(p => p.isForeign).reduce((sum, p) => sum + (Number(p.salary) || 0), 0))}억 · 데드캡 ${U.round1(deadCap)}억</div><div>캡 사용률 ${cap > 0 ? Math.round(salary / cap * 100) : 0}%</div></div>`;
        $('team-cap-modal').style.display = 'flex';
    }

    function closeTeamCapModal() {
        const modal = $('team-cap-modal');
        if (modal) modal.style.display = 'none';
    }

    function closePlayerBioModal() {
        const el = $('player-bio-pip');
        if (el) el.style.display = 'none';
    }

    function renderThemeButtons() {
        document.querySelectorAll('.theme-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.theme === S.theme);
        });
    }

    function renderSettings() {
        const toggle = $('settings-season-presentation');
        if (toggle) toggle.checked = S.seasonPresentationEnabled !== false;
        const debugToggle = $('settings-debug-mode');
        if (debugToggle) debugToggle.checked = !!S.debugMode;

        const teamCard = $('settings-team-change-card');
        const teamSelect = $('settings-team-select');
        const teamStatus = $('settings-team-change-status');
        const roomPlayers = S.playersInRoom || [];
        const inMultiplayerRoom = !S.isSingleMode && roomPlayers.length > 0;
        if (teamCard) teamCard.style.display = '';
        if (teamSelect) {
            const occupied = new Set(roomPlayers.filter(player => player.teamName !== S.myTeamName).map(player => player.teamName));
            const options = inMultiplayerRoom ? C.KBO_TEAMS.filter(team => !occupied.has(team)) : C.KBO_TEAMS;
            teamSelect.innerHTML = options.map(team => `<option value="${U.escHTML(team)}">${U.escHTML(team)}${team === S.myTeamName ? ' · 현재' : ''}</option>`).join('');
            teamSelect.value = options.includes(S.myTeamName) ? S.myTeamName : (options[0] || '');
            if (teamStatus) teamStatus.textContent = inMultiplayerRoom
                ? `현재 담당 구단: ${S.myTeamName} · 다른 단장이 맡은 구단은 목록에서 제외됩니다.`
                : `현재 담당 구단: ${S.myTeamName}`;
        }
    }

    function updateUI() {
        const latestMovement = (S.playerMovementLog || [])[0];
        if (latestMovement && latestMovement.id) showPlayerMovement(latestMovement);
        renderLog();
        renderHeader();
        renderRoster();
        renderStandings();
        renderSeasonControls();
        renderWarRankings();
        renderMarket('foreign');
        renderMarket('fa');
        renderTradeBlock();
        renderMyTradeBlock();
        renderOffseason();
        renderHistory();
        renderThemeButtons();
        renderSettings();
        if (root.BGM.App && root.BGM.App.scheduleAutoSave) root.BGM.App.scheduleAutoSave();
    }

    root.BGM.UI = {
        toast,
        showPlayerMovement,
        playChimeSound,
        showStarAwakening,
        closeStarAwakening,
        showSeasonSummary,
        revealSeasonAward,
        skipSeasonAwards,
        openSeasonSummary,
        closeSeasonSummary,
        appendLog,
        setPipAlert,
        addChat,
        renderLobbyList,
        renderRoster,
        renderWarRankings,
        renderMarket,
        renderOffseason,
        renderMyTradeBlock,
        renderHistory,
        openPlayerBioModal,
        openTeamCapModal,
        closeTeamCapModal,
        closePlayerBioModal,
        renderThemeButtons,
        renderSettings,
        renderSeasonFinale,
        updateUI
    };
})(window);
