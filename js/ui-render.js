/* KBO GM Simulator v1.1 - Clean 5-Tab UI Renderer */
(function (root) {
    const C = root.BGM.C;
    const U = root.BGM.U;
    const S = root.BGM.State;
    const E = root.BGM.Engine;
    const CH = root.BGM.Charts;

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

    function appendLog(msg) {
        S.logs.unshift(`<div class="log-entry">${msg}</div>`);
        if (S.logs.length > 150) S.logs.length = 150;
        const box = $('game-log');
        if (box) box.innerHTML = S.logs.join('');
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
        setText('banner-pos-stat', `선${pw.starterGrade} 불${pw.relieverGrade} 포${pw.catcherGrade} 내${pw.infieldGrade} 외${pw.outfieldGrade}`);
        setText('banner-roster-stat', `1군 ${tier1Count}/28 · 2군 ${tier2Count}`);
        setText('gm-level-badge', `Lv.${S.gmLevel}`);
        setText('roster-count', String(roster.length));
        setText('banner-gm-exp-stat', `${S.gmExp}/${S.gmLevel * 50}`);

        const advBtn = $('banner-advance-btn');
        if (advBtn) {
            const advLabelMap = {
                Q1_READY: '▶ 1분기 진행',
                TRADE_1: '▶ 2분기 진행',
                TRADE_2: '▶ 3분기 진행',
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

    function buildPlayerRowHTML(p, slot, isOtherTeam = false) {
        const badges = CH.getPlayerBadgesHTML(p);
        let slotHTML;
        if (slot) {
            const cls = slot.role === '주전' ? 'slot-starter' : (slot.role === '후보' ? 'slot-backup' : 'slot-reserve');
            slotHTML = `<span class="slot-badge ${cls}">${slot.role}</span> <b style="font-size:0.74rem; color:var(--accent-blue);">${slot.name}</b>`;
        } else {
            slotHTML = `<span class="tier-badge ${p.tier === 1 ? 'tier-1' : 'tier-2'}">${p.tier === 1 ? '1군' : '2군'}</span>`;
        }

        const isProt24 = p.tier === 2 && p.age < 24 && !p.isForeign;
        const protHTML = isProt24 ? `<span class="protected-badge">🛡️보존</span>` : '';
        const tradeBtn = isOtherTeam ? '-' : (p.isUntradeable
            ? `<button class="btn btn-xs btn-danger" onclick="BGM.App.toggleTradeProtection('${p.id}')">🛡️불가</button>`
            : `<button class="btn btn-xs btn-neutral" onclick="BGM.App.toggleTradeProtection('${p.id}')">🔓가능</button>`);

        let actions;
        if (isOtherTeam) {
            actions = `<span style="font-size:0.72rem; color:var(--text-muted);">열람 전용</span>`;
        } else if (p.isPostedInMLB) {
            actions = `<span style="color:var(--accent-blue); font-weight:700; font-size:0.74rem;">✈️MLB 활약</span>`;
        } else if (p.tier === 1) {
            const canMulti = !p.isForeign && p.contractYears <= 2 && p.age <= 34 && p.current >= 7;
            actions = `
                <div style="display:flex; gap:3px; justify-content:center; flex-wrap:wrap;">
                    <button class="btn btn-xs btn-warning" onclick="BGM.App.toggleTier('${p.id}')">말소</button>
                    ${canMulti ? `<button class="btn btn-xs btn-info" onclick="BGM.App.signMultiYear('${p.id}')" title="비FA 다년계약 (프리미엄 포함)">다년</button>` : ''}
                    ${p.isForeign ? `<button class="btn btn-xs btn-danger" onclick="BGM.App.releaseForeignPlayer('${p.id}')">방출</button>` : ''}
                </div>`;
        } else {
            actions = `
                <div style="display:flex; gap:3px; justify-content:center;">
                    <button class="btn btn-xs btn-success" onclick="BGM.App.toggleTier('${p.id}')">콜업</button>
                    <button class="btn btn-xs ${p.isLockedToTier2 ? 'btn-purple' : 'btn-neutral'}" onclick="BGM.App.toggleLockTier2('${p.id}')">${p.isLockedToTier2 ? '🔒' : '🔓'}</button>
                    ${p.isForeign ? `<button class="btn btn-xs btn-danger" onclick="BGM.App.releaseForeignPlayer('${p.id}')">방출</button>` : ''}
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
                <td><b>${p.salary}억</b> <span class="contract-pill ${p.contractYears >= 3 ? 'long' : ''}">${p.contractYears}년</span>${protHTML}</td>
                <td>${tradeBtn}</td>
                <td>${actions}</td>
            </tr>
        `;
    }

    function renderRoster() {
        const teamSel = $('roster-team-select');
        if (teamSel && teamSel.options.length <= 1) {
            teamSel.innerHTML = C.KBO_TEAMS.map(t => `<option value="${U.escHTML(t)}">${t === S.myTeamName ? `내 구단: ${U.escHTML(t)}` : U.escHTML(t)}</option>`).join('');
            teamSel.value = S.viewingTeamName || S.myTeamName;
        }
        const targetTeam = S.viewingTeamName || S.myTeamName;
        const isOther = targetTeam !== S.myTeamName;
        const tbody = $('roster-list');
        if (!tbody) return;
        const myRoster = S.allTeamRosters[targetTeam] || [];
        const q = (S.rosterSearchQuery || '').trim().toLowerCase();
        const matchSearch = p => !q || p.name.toLowerCase().includes(q) || p.position.toLowerCase().includes(q);
        const sorter = (a, b) => {
            const va = playerSortVal(a, S.rosterSortField);
            const vb = playerSortVal(b, S.rosterSortField);
            return S.rosterSortOrder === 'asc' ? va - vb : vb - va;
        };

        const rows = [];
        const slots = E.assignLineupSlotsForRoster(myRoster);

        if (S.currentPosFilter === '2군') {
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
                    <td><b>${U.escHTML(t.name)}</b></td>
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
        setDisabled('sim-q1-btn', p !== 'Q1_READY');
        setDisabled('sim-q2-btn', p !== 'TRADE_1');
        setDisabled('sim-q3-btn', p !== 'TRADE_2');
        setDisabled('sim-q4-btn', p !== 'TRADE_3');
        setDisabled('ps-btn', !(p === 'PS_READY' || p === 'PS_IN_PROGRESS'));
        setDisabled('next-year-btn', p !== 'OFFSEASON_READY');
        setDisabled('start-new-season-btn', p !== 'OFFSEASON');

        const descMap = {
            Q1_READY: ['1분기 준비 중 (1~36G)', '1분기 진행 버튼을 눌러 시즌을 개막하세요.'],
            TRADE_1: ['1분기 완료', '영입 탭에서 트레이드를 검토하거나 2분기를 진행하세요.'],
            TRADE_2: ['2분기 완료', '영입 탭에서 트레이드를 검토하거나 3분기를 진행하세요.'],
            TRADE_3: ['3분기 완료', '마지막 트레이드 점검 후 4분기를 진행하세요.'],
            PS_READY: ['정규시즌(144G) 종료', '포스트시즌 개막 버튼을 눌러 가을야구를 시작하세요.'],
            PS_IN_PROGRESS: [`${C.ROUND_NAMES[S.psData.currentRound] || '포스트시즌'} 진행 중`, `${S.psData.teamA?.name || ''} ${S.psData.winsA}승 vs ${S.psData.teamB?.name || ''} ${S.psData.winsB}승`],
            OFFSEASON_READY: ['한국시리즈 & 시상식 종료', '오프시즌 진입 버튼을 눌러 재계약과 드래프트를 진행하세요.'],
            OFFSEASON: ['오프시즌 진행 중', '영입 탭의 오프시즌에서 재계약·드래프트 후 다음 시즌을 개막하세요.']
        };
        const [title, desc] = descMap[p] || [p, ''];
        if ($('banner-phase-title')) $('banner-phase-title').textContent = `📌 ${title}`;
        if ($('banner-phase-desc')) $('banner-phase-desc').textContent = desc;
        if ($('banner-power-line')) {
            const pw = E.calculateTeamPowerBreakdown(E.getMyRoster());
            $('banner-power-line').innerHTML = `내 팀 전력: <b>${pw.overallGrade} (${pw.overallNum.toFixed(2)})</b> · 평균 노련함 <b>Lv.${pw.avgExpLevel.toFixed(1)}</b>`;
        }
        const readyList = $('season-ready-status-list');
        if (readyList) {
            const humans = S.playersInRoom.length > 0 ? S.playersInRoom : [{ name: S.myGMName, teamName: S.myTeamName, isSeasonReady: S.mySeasonReady }];
            readyList.innerHTML = humans.map(h =>
                `<span class="ready-chip ${h.isSeasonReady ? 'ready' : ''}">${U.escHTML(h.name)}(${U.escHTML(h.teamName)}): ${h.isSeasonReady ? '⭕ 준비' : '❌ 대기'}</span>`
            ).join('');
        }
    }

    function renderWarRankings() {
        const pBody = $('war-pitcher-list');
        const bBody = $('war-batter-list');
        if (!pBody || !bBody) return;
        const teamSel = $('war-team-filter');
        if (teamSel && teamSel.options.length <= 1) {
            teamSel.innerHTML = `<option value="ALL">전체 구단</option>` +
                C.KBO_TEAMS.map(t => `<option value="${U.escHTML(t)}">${U.escHTML(t)}</option>`).join('');
            teamSel.value = S.warViewTeam;
        }

        const all = [];
        C.KBO_TEAMS.forEach(team => {
            (S.allTeamRosters[team] || []).forEach(p => {
                if (p.tier === 1) all.push({ ...p, currentTeam: team });
            });
        });

        let filtered = all;
        if (S.warViewTeam !== 'ALL') filtered = filtered.filter(p => p.currentTeam === S.warViewTeam);
        const q = (S.warViewSearch || '').trim().toLowerCase();
        if (q) filtered = filtered.filter(p => p.name.toLowerCase().includes(q) || p.currentTeam.toLowerCase().includes(q));

        const isCareer = S.warViewMetric === 'career';
        const sortFn = (a, b) => isCareer
            ? (b.warCareerRaw || 0) - (a.warCareerRaw || 0)
            : (b.warSeasonRaw || 0) - (a.warSeasonRaw || 0);
        const limit = S.warViewLimit || 20;

        const renderRows = list => list.sort(sortFn).slice(0, limit).map(p => {
            const w = isCareer ? (Number(p.warCareer) || 0) : (Number(p.warSeason) || 0);
            return `
                <tr class="${p.currentTeam === S.myTeamName ? 'my-team-row' : ''}">
                    <td>${U.escHTML(p.position)}</td>
                    <td style="text-align:left; white-space:nowrap;"><span class="player-name-link" onclick="BGM.UI.openPlayerBioModal('${p.id}')">${U.escHTML(p.name)}</span>${CH.getPlayerBadgesHTML(p)}</td>
                    <td style="white-space:nowrap;">${U.escHTML(p.currentTeam.split(' ')[0])}</td>
                    <td><b style="color:${w < 0 ? 'var(--accent-red)' : 'var(--accent-blue)'};">${w.toFixed(1)}</b></td>
                </tr>
            `;
        }).join('') || `<tr><td colspan="4" style="padding:14px; color:var(--text-muted);">데이터 없음</td></tr>`;

        pBody.innerHTML = renderRows(filtered.filter(p => p.position === '선발' || p.position === '불펜'));
        bBody.innerHTML = renderRows(filtered.filter(p => p.position === '포수' || p.position === '내야수' || p.position === '외야수'));
    }

    // ─── Acquisition Hub (Foreign / FA / AI Trade / My Trade / Offseason) ──
    function renderMarket(type) {
        const tbody = $(type === 'fa' ? 'fa-market-list' : 'foreign-market-list');
        if (!tbody) return;
        const pool = (S.marketPool && S.marketPool[type]) || [];
        const turnTeam = E.getMarketTurnTeam(type);
        const isMyTurn = !turnTeam || turnTeam === S.myTeamName || S.isSingleMode;

        if (type === 'fa') {
            const orderText = $('fa-order-text');
            if (orderText) {
                const q = S.faTurnQueue || [];
                const idxNow = S.marketTurnIdx.fa || 0;
                orderText.innerHTML = q.length > 0
                    ? `FA 랜덤 3장 순서: ` + q.map((t, i) =>
                        `<span class="fa-queue-chip ${i < idxNow ? 'done' : (t === turnTeam && i >= idxNow && i === q.findIndex((x, k) => k >= idxNow && x === turnTeam) ? 'current' : '')}">${U.escHTML(t)}</span>`
                    ).join('')
                    : 'FA 순서 준비 중';
            }
            if ($('fa-pass-btn')) $('fa-pass-btn').disabled = !isMyTurn || !turnTeam;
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
                <td style="text-align:left;"><b>${U.escHTML(p.name)}</b>${CH.getPlayerBadgesHTML(p)}${p.retentionTeam ? `<span class="tag-badge tag-fa">보류:${U.escHTML(p.retentionTeam.split(' ')[0])}</span>` : ''}</td>
                <td>${p.age}세</td>
                <td>${CH.getGradeBadgeHTML(p.current)}</td>
                <td>${CH.getExpCellHTML(p)}</td>
                <td>${CH.getGradeBadgeHTML(p.potential)}</td>
                <td><b>${p.salary}억</b></td>
                <td><span class="contract-pill">${p.contractYears}년</span></td>
                <td><button class="btn btn-xs btn-success" ${isMyTurn ? '' : 'disabled'} onclick="BGM.App.signMarketPlayer('${type}', '${p.id}')">영입</button></td>
            </tr>
        `).join('');
    }

    function renderTradeBlock() {
        const container = $('trade-block-container');
        if (!container) return;
        const proposals = S.tradeProposalsMap[S.myTeamName] || [];
        if (proposals.length === 0) {
            container.innerHTML = `<div class="notice-box" style="text-align:center; padding:24px;">분기 진행(36G, 72G, 108G) 완료 시 AI 구단 트레이드 제안서가 도착합니다.</div>`;
            return;
        }
        container.innerHTML = `<div class="card-grid">` + proposals.map(tr => `
            <div class="trade-card">
                <div class="trade-card-header">
                    <span>🤝 ${U.escHTML(tr.fromTeam)} 제안</span>
                    <span class="tag-badge ${tr.status === 'PENDING' ? 'tag-foreign' : tr.status === 'ACCEPTED' ? 'tag-legend' : 'tag-toxic'}">${tr.status === 'PENDING' ? '대기' : tr.status === 'ACCEPTED' ? '수락' : '거절'}</span>
                </div>
                <div class="trade-box">
                    <div style="font-size:0.72rem; color:var(--accent-red); font-weight:800;">보내는 선수 (가치 ${tr.giveVal})</div>
                    <b>${U.escHTML(tr.give.name)}</b> (${tr.give.position}, ${tr.give.age}세) ${CH.getGradeBadgeHTML(tr.give.current)} / 잠재 ${CH.getGradeBadgeHTML(tr.give.potential)}
                    <div><span class="contract-pill ${tr.give.contractYears >= 3 ? 'long' : ''}">계약 ${tr.give.contractYears}년</span> · <b>${tr.give.salary}억</b></div>
                </div>
                <div class="trade-box" style="background:var(--accent-blue-soft);">
                    <div style="font-size:0.72rem; color:var(--accent-blue); font-weight:800;">받는 선수 (가치 ${tr.receiveVal})</div>
                    <b>${U.escHTML(tr.receive.name)}</b> (${tr.receive.position}, ${tr.receive.age}세) ${CH.getGradeBadgeHTML(tr.receive.current)} / 잠재 ${CH.getGradeBadgeHTML(tr.receive.potential)}
                    <div><span class="contract-pill ${tr.receive.contractYears >= 3 ? 'long' : ''}">계약 ${tr.receive.contractYears}년</span> · <b>${tr.receive.salary}억</b></div>
                </div>
                <div style="display:flex; gap:6px; justify-content:flex-end;">
                    <button class="btn btn-sm btn-success" ${tr.status === 'PENDING' ? '' : 'disabled'} onclick="BGM.App.acceptTrade('${tr.id}')">수락</button>
                    <button class="btn btn-sm btn-danger" ${tr.status === 'PENDING' ? '' : 'disabled'} onclick="BGM.App.declineTrade('${tr.id}')">거절</button>
                </div>
            </div>
        `).join('') + `</div>`;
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
        const postBox = $('posting-requests-container');
        const cands = S.postingCandidatesMap[S.myTeamName] || [];
        if (postBox) {
            postBox.innerHTML = cands.length === 0
                ? `<div class="notice-box">현재 해외 포스팅 요청 선수가 없습니다.</div>`
                : cands.map(p => `
                    <div class="trade-card" style="margin-bottom:8px; flex-direction:row; justify-content:space-between; align-items:center; flex-wrap:wrap;">
                        <div><b>✈️ ${U.escHTML(p.name)}</b> (${p.position}, ${p.age}세) ${CH.getGradeBadgeHTML(p.current)} Lv.${p.expLevel}</div>
                        <div style="display:flex; gap:6px;">
                            <button class="btn btn-sm btn-success" onclick="BGM.App.handlePosting('${p.id}', true)">승인</button>
                            <button class="btn btn-sm btn-danger" onclick="BGM.App.handlePosting('${p.id}', false)">거절</button>
                        </div>
                    </div>
                `).join('');
        }

        const resignBody = $('resign-list');
        if (resignBody) {
            const list = S.resignCandidatesMap[S.myTeamName] || [];
            resignBody.innerHTML = list.length === 0
                ? `<tr><td colspan="6" style="padding:18px; color:var(--text-muted);">만료 예정 선수가 없습니다.</td></tr>`
                : list.map(c => `
                    <tr>
                        <td>${U.escHTML(c.position)}</td>
                        <td><b>${U.escHTML(c.name)}</b> <span class="exp-pill exp-lv-mid">Lv.${c.expLevel || 1}</span></td>
                        <td>${c.age}세</td>
                        <td>${CH.getGradeBadgeHTML(c.current)}</td>
                        <td>${CH.getGradeBadgeHTML(c.potential)}</td>
                        <td>
                            ${c.decided ? `<span style="color:var(--text-muted); font-weight:700;">처리 완료</span>` : `
                                <div style="display:flex; gap:4px; justify-content:center; flex-wrap:wrap;">
                                    ${c.options.map((opt, idx) => `<button class="btn btn-xs btn-success" onclick="BGM.App.handleResign('${c.playerId}', ${idx}, true)">${U.escHTML(opt.label)}</button>`).join('')}
                                    <button class="btn btn-xs btn-danger" onclick="BGM.App.handleResign('${c.playerId}', 0, false)">방출</button>
                                </div>
                            `}
                        </td>
                    </tr>
                `).join('');
        }

        const turnTeam = E.getCurrentDraftTurnTeam();
        const isMyTurn = !turnTeam || turnTeam === S.myTeamName || S.isSingleMode;
        if ($('draft-picks-status')) {
            $('draft-picks-status').innerHTML = `현재 지명 차례: <b>${turnTeam ? U.escHTML(turnTeam) : '드래프트 종료'}</b> | 내 지명: <b>${S.draftPicksCountMap[S.myTeamName] || 0}/5</b>`;
        }
        if ($('draft-pass-btn')) $('draft-pass-btn').disabled = !isMyTurn || S.phase !== 'OFFSEASON';

        const draftBody = $('draft-list');
        if (draftBody) {
            draftBody.innerHTML = S.draftPool.length === 0
                ? `<tr><td colspan="7" style="padding:18px; color:var(--text-muted);">오프시즌 진입 시 신인 드래프트 풀이 생성됩니다.</td></tr>`
                : S.draftPool.map(p => `
                    <tr class="player-row-clickable" ondblclick="BGM.UI.openPlayerBioModal('${p.id}')">
                        <td>${U.escHTML(p.position)}</td>
                        <td style="text-align:left;"><b>${U.escHTML(p.name)}</b>${CH.getPlayerBadgesHTML(p)}${p.retentionTeam ? `<span class="tag-badge tag-fa">보류:${U.escHTML(p.retentionTeam.split(' ')[0])}</span>` : ''}</td>
                        <td>${p.age}세</td>
                        <td>${CH.getGradeBadgeHTML(p.current)}</td>
                        <td>${CH.getScoutRangeBadgeHTML(p)}</td>
                        <td>${p.salary}억</td>
                        <td><button class="btn btn-xs btn-success" ${isMyTurn && S.phase === 'OFFSEASON' ? '' : 'disabled'} onclick="BGM.App.pickDraft('${p.id}')">지명</button></td>
                    </tr>
                `).join('');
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
                        <div class="award-highlight-grid">
                            <div class="award-pill-card">
                                <div style="font-size:0.74rem; font-weight:800; color:var(--accent-gold);">🏆 정규시즌 MVP</div>
                                <div style="font-size:1rem; font-weight:800; margin-top:2px;">${a.mvp ? `${U.escHTML(a.mvp.name)} <small>(${U.escHTML(a.mvp.team)})</small>` : '-'}</div>
                                ${a.mvp ? `<div style="font-size:0.76rem;">${a.mvp.position} · WAR <b>${a.mvp.war.toFixed(1)}</b> · Lv.${a.mvp.expLevel}</div>` : ''}
                            </div>
                            <div class="award-pill-card" style="background:var(--accent-blue-soft);">
                                <div style="font-size:0.74rem; font-weight:800; color:var(--accent-blue);">🌟 신인왕</div>
                                <div style="font-size:1rem; font-weight:800; margin-top:2px;">${a.roy ? `${U.escHTML(a.roy.name)} <small>(${U.escHTML(a.roy.team)})</small>` : '해당 없음'}</div>
                                ${a.roy ? `<div style="font-size:0.76rem;">${a.roy.position} · WAR <b>${a.roy.war.toFixed(1)}</b> · Lv.${a.roy.expLevel}</div>` : ''}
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
            legBox.innerHTML = `🏛️ <b>${U.escHTML(S.myTeamName)} 구단 레거시 특전</b>: 영구결번 ${lb.retiredCount}명 · 명예의 전당 ${lb.hofCount}명 · MLB 배출 ${lb.mlbCount}명 → <b>샐러리캡 +${lb.capBonus.toFixed(1)}억</b> · 단장 EXP <b>+${lb.expBonus}</b> · 레전드 등장 <b>+${Math.round(lb.legendBonusChance * 100)}%</b>`;
        }
        const retired = [], hof = [], mlb = [];
        C.KBO_TEAMS.forEach(t => {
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
                : arr.map(x => `
                    <div class="hof-card ${cls}">
                        <b>${U.escHTML(x.name)}</b> <span style="font-size:0.75rem; color:var(--text-muted);">(${U.escHTML(x.position)} · ${U.escHTML(x.team)})</span>
                        <div style="font-size:0.78rem; margin-top:4px;">${x.teamWar != null ? `팀 누적 WAR: <b>${Number(x.teamWar).toFixed(1)}</b>` : `진출: <b>${U.escHTML(x.club || 'MLB')}</b>`} · ${x.year}년</div>
                    </div>
                `).join('');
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

        const champsHTML = (p.championships || []).length > 0
            ? (p.championships || []).map(c => `<span class="tag-badge tag-legend">🏆 ${U.escHTML(c)}</span>`).join(' ')
            : '아직 우승 경력 없음';

        const recentGrowth = (p.growthHistory || []).slice(-5).reverse().map(g =>
            `<div style="font-size:0.76rem; padding:3px 0; border-bottom:1px dashed var(--border-color);">${g.year} Q${g.qNum}: ${U.valToGrade(g.oldCurr)} → <b>${U.valToGrade(g.newCurr)}</b> <span style="color:var(--text-muted);">(${U.escHTML(g.reason)})</span></div>`
        ).join('') || `<div style="font-size:0.76rem; color:var(--text-muted);">기량 변동 기록이 없습니다.</div>`;

        $('bio-pip-body').innerHTML = `
            <div class="bio-card-section" style="background:var(--accent-blue-soft);">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <div>
                        <b style="font-size:1.1rem;">${U.escHTML(p.name)}</b> ${CH.getPlayerBadgesHTML(p)}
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
                    <span style="color:var(--accent-gold);">Lv.${info.level} ${U.escHTML(info.title)} (+${info.bonus.toFixed(2)})</span>
                </div>
                <div style="height:8px; background:var(--border-color); border-radius:999px; overflow:hidden; margin-bottom:5px;">
                    <div style="height:100%; width:${info.progressPct}%; background:linear-gradient(90deg, #f59e0b, #ea580c);"></div>
                </div>
                <div style="font-size:0.76rem;">누적 EXP: <b>${info.exp}</b>${info.nextExp ? ` / 다음 레벨 ${info.nextExp}` : ' (MAX)'}</div>
            </div>
            <div class="bio-card-section">
                <div class="bio-card-title">
                    <span>📊 연도별 WAR</span>
                    <span>시즌 <b>${(p.warSeason || 0).toFixed(1)}</b> · 통산 <b>${(p.warCareer || 0).toFixed(1)}</b></span>
                </div>
                ${CH.renderWARChartSVG(p)}
            </div>
            <div class="bio-card-section">
                <div class="bio-card-title"><span>📜 소속 이력 & 우승 경력</span></div>
                <div style="font-size:0.79rem; margin-bottom:4px;"><b>구단:</b> ${teamHistoryHTML}</div>
                <div style="font-size:0.79rem;"><b>우승:</b> ${champsHTML}</div>
            </div>
            <div class="bio-card-section">
                <div class="bio-card-title"><span>⚡ 최근 성장/에이징 기록</span></div>
                ${recentGrowth}
            </div>
        `;
        $('player-bio-pip').style.display = 'flex';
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

    function updateUI() {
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
    }

    root.BGM.UI = {
        toast,
        playChimeSound,
        appendLog,
        setPipAlert,
        addChat,
        renderLobbyList,
        renderRoster,
        renderWarRankings,
        renderMarket,
        renderMyTradeBlock,
        renderHistory,
        openPlayerBioModal,
        closePlayerBioModal,
        renderThemeButtons,
        updateUI
    };
})(window);
