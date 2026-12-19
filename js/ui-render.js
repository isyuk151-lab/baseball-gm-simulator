/* KBO GM Simulator v1.0 - Fast Batch UI Renderer */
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

    function setPipAlert(text) {
        S.latestAlert = text;
        const el = $('pip-alert-box');
        if (el) el.textContent = `🔔 ${text}`;
    }

    function addChat(msg, relay = false) {
        S.chats.push(msg);
        if (S.chats.length > 80) S.chats.shift();
        const box = $('pip-chat-log');
        if (box) {
            box.innerHTML = S.chats.map(c =>
                `<div style="margin-bottom:4px;"><b>${U.escHTML(c.name)}:</b> ${U.escHTML(c.text)}</div>`
            ).join('');
            box.scrollTop = box.scrollHeight;
        }
        if (relay && root.BGM.Net) {
            if (S.isHost) root.BGM.Net.broadcastPayload({ type: 'CHAT_MSG', msg });
            else root.BGM.Net.sendToHost({ type: 'CHAT_MSG', msg });
        }
    }

    // ─── Lobby ──────────────────────────────────────────────────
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

    // ─── Top Header & KPIs ──────────────────────────────────────
    function renderHeader() {
        const me = S.playersInRoom.find(p => p.peerId === S.myPeerId);
        const gmName = me ? me.name : S.myGMName;
        const roster = E.getMyRoster();
        const totalSal = E.getMyTotalSalary();
        const effCap = E.getEffectiveCap(S.myTeamName);
        const deadCap = S.teamDeadCapMap[S.myTeamName] || 0;

        const phaseLabels = {
            Q1_READY: '1분기 준비',
            TRADE_1: '1분기 완료 · 트레이드',
            TRADE_2: '2분기 완료 · 트레이드',
            TRADE_3: '3분기 완료 · 트레이드',
            PS_READY: '포스트시즌 대기',
            PS_IN_PROGRESS: '포스트시즌 진행 중',
            OFFSEASON_READY: '오프시즌 대기',
            OFFSEASON: '오프시즌 진행 중'
        };

        const setText = (id, t) => { const el = $(id); if (el) el.textContent = t; };
        setText('current-year', `${S.currentYear}년`);
        setText('my-team-badge', `${S.myTeamName} (${gmName})`);
        setText('gm-level-badge', `단장 Lv.${S.gmLevel} (${S.gmExp}/${S.gmLevel * 50})`);
        setText('current-phase-badge', phaseLabels[S.phase] || S.phase);
        setText('roster-count', String(roster.length));
        setText('emergency-refill-text', String(S.emergencyRefillCountMap[S.myTeamName] || 0));

        const salEl = $('total-salary');
        if (salEl) {
            salEl.textContent = `${totalSal}억 / ${effCap}억${deadCap > 0 ? ` (데드캡 ${deadCap}억)` : ''}`;
            salEl.style.color = totalSal > effCap ? 'var(--accent-red)' : 'var(--accent-blue)';
        }

        const roomBadge = $('header-room-badge');
        if (roomBadge) {
            if (S.isSingleMode || !S.myPeerId) {
                roomBadge.style.display = 'none';
            } else {
                roomBadge.style.display = 'inline-block';
                roomBadge.textContent = S.isHost ? `방장 · 코드: ${S.myPeerId}` : `게스트 · ${S.playersInRoom.length}명`;
            }
        }
    }

    function renderRosterKPIs() {
        const box = $('roster-kpi-grid');
        if (!box) return;
        const roster = E.getMyRoster();
        const pw = E.calculateTeamPowerBreakdown(roster);
        const tier1 = roster.filter(p => p.tier === 1);
        const seasonWarSum = tier1.reduce((s, p) => s + (Number(p.warSeasonRaw) || 0), 0);
        const expWarSum = tier1.reduce((s, p) => s + (Number(p.warExpSeasonRaw) || 0), 0);
        const expShare = seasonWarSum > 0.1 ? Math.round((expWarSum / seasonWarSum) * 100) : 0;

        box.innerHTML = `
            <div class="kpi-card">
                <div class="kpi-label">팀 실효 종합 전력</div>
                <div class="kpi-value">${CH.getGradeBadgeHTML(pw.overallNum)} <span>${pw.overallNum.toFixed(2)}</span></div>
                <div class="kpi-sub">순수 능력 ${pw.rawOverallNum.toFixed(2)} + <b style="color:#b45309;">노련함 +${pw.expBonusOverall.toFixed(2)}</b></div>
            </div>
            <div class="kpi-card">
                <div class="kpi-label">1군 평균 경험치 레벨</div>
                <div class="kpi-value" style="color:var(--accent-gold);">Lv.${pw.avgExpLevel.toFixed(1)}</div>
                <div class="kpi-sub">1군 엔트리 ${tier1.length} / 28명 · 전체 ${roster.length}명</div>
            </div>
            <div class="kpi-card">
                <div class="kpi-label">1군 시즌 WAR 합계</div>
                <div class="kpi-value" style="color:var(--accent-blue);">${seasonWarSum.toFixed(1)}</div>
                <div class="kpi-sub">노련함 기여 +${expWarSum.toFixed(1)} WAR (${expShare}%)</div>
            </div>
            <div class="kpi-card">
                <div class="kpi-label">포지션별 실효 전력</div>
                <div class="kpi-value" style="font-size:0.86rem; gap:4px; flex-wrap:wrap;">
                    선발${pw.starterGrade} · 불펜${pw.relieverGrade} · 포${pw.catcherGrade} · 내${pw.infieldGrade} · 외${pw.outfieldGrade}
                </div>
                <div class="kpi-sub">비중: 선발30 · 불펜20 · 포8 · 내25 · 외17</div>
            </div>
        `;
    }

    // ─── Roster Tab ─────────────────────────────────────────────
    function playerSortVal(p, field) {
        if (field === 'effective') return U.getEffectiveRating(p);
        if (field === 'exp') return Number(p.exp) || 0;
        if (field === 'warSeason') return Number(p.warSeasonRaw) || 0;
        return Number(p[field]) || 0;
    }

    function buildPlayerRowHTML(p, slot) {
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
        const tradeBtn = p.isUntradeable
            ? `<button class="btn btn-xs btn-danger" onclick="BGM.App.toggleTradeProtection('${p.id}')">🛡️불가</button>`
            : `<button class="btn btn-xs btn-neutral" onclick="BGM.App.toggleTradeProtection('${p.id}')">🔓가능</button>`;

        let actions;
        if (p.isPostedInMLB) {
            actions = `<span style="color:var(--accent-blue); font-weight:700; font-size:0.74rem;">✈️MLB 활약 중</span>`;
        } else if (p.tier === 1) {
            actions = `
                <div style="display:flex; gap:3px; justify-content:center;">
                    <button class="btn btn-xs btn-warning" onclick="BGM.App.toggleTier('${p.id}')">2군 말소</button>
                    ${p.isForeign ? `<button class="btn btn-xs btn-danger" onclick="BGM.App.releaseForeignPlayer('${p.id}')">방출</button>` : ''}
                </div>`;
        } else {
            actions = `
                <div style="display:flex; gap:3px; justify-content:center;">
                    <button class="btn btn-xs btn-success" onclick="BGM.App.toggleTier('${p.id}')">1군 등록</button>
                    <button class="btn btn-xs ${p.isLockedToTier2 ? 'btn-purple' : 'btn-neutral'}" onclick="BGM.App.toggleLockTier2('${p.id}')">${p.isLockedToTier2 ? '🔒고정' : '🔓자유'}</button>
                    ${p.isForeign ? `<button class="btn btn-xs btn-danger" onclick="BGM.App.releaseForeignPlayer('${p.id}')">방출</button>` : ''}
                </div>`;
        }

        const sWar = Number(p.warSeason) || 0;
        const eWar = Number(p.warExpSeason) || 0;

        return `
            <tr class="player-row-clickable" ondblclick="BGM.UI.openPlayerBioModal('${p.id}')" title="더블클릭하여 상세 약력 보기">
                <td>${slotHTML}</td>
                <td><b>${U.escHTML(p.position)}</b></td>
                <td style="text-align:left; white-space:nowrap;"><b>${U.escHTML(p.name)}</b>${badges}</td>
                <td>${p.age}세 <span style="color:var(--text-muted); font-size:0.72rem;">(${p.teamTenure || 1}년)</span></td>
                <td>${CH.getGradeBadgeHTML(p.current)}</td>
                <td>${CH.getExpCellHTML(p)}</td>
                <td>${CH.getEffectiveRatingCellHTML(p)}</td>
                <td>${CH.getGradeBadgeHTML(p.potential)}</td>
                <td>
                    <b style="color:${sWar < 0 ? 'var(--accent-red)' : 'var(--accent-blue)'};">${sWar.toFixed(1)}</b>
                    ${eWar > 0.04 ? `<div style="font-size:0.65rem; color:#b45309;">노련+${eWar.toFixed(1)}</div>` : ''}
                </td>
                <td><b>${p.salary}억</b><div style="font-size:0.68rem; color:var(--text-muted);">${p.contractYears}년${protHTML}</div></td>
                <td>${tradeBtn}</td>
                <td>${actions}</td>
            </tr>
        `;
    }

    function renderRoster() {
        renderRosterKPIs();
        const tbody = $('roster-list');
        if (!tbody) return;
        const myRoster = E.getMyRoster();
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
            if (list.length === 0) {
                rows.push(`<tr><td colspan="12" style="padding:22px; color:var(--text-muted);">조건에 맞는 2군 선수가 없습니다.</td></tr>`);
            } else {
                list.forEach(p => rows.push(buildPlayerRowHTML(p, null)));
            }
        } else if (S.currentPosFilter === 'POSTING') {
            const active = myRoster.filter(p =>
                ((!p.isLegend && p.teamTenure >= 7 && p.current >= 12) ||
                 (p.isLegend && p.teamTenure >= 5 && p.current >= 12) ||
                 p.hasMLBBadge) && matchSearch(p)
            );
            const posted = (S.postedPlayersMap[S.myTeamName] || []).filter(matchSearch).map(p => ({ ...p, isPostedInMLB: true, tier: 0 }));
            const combined = [...active, ...posted];
            if (combined.length === 0) {
                rows.push(`<tr><td colspan="12" style="padding:22px; color:var(--text-muted);">포스팅 자격 또는 해외파 선수가 없습니다.</td></tr>`);
            } else {
                combined.forEach(p => rows.push(buildPlayerRowHTML(p, null)));
            }
        } else {
            let filteredSlots = slots;
            if (S.currentPosFilter !== 'ALL' && S.currentPosFilter !== '1군') {
                filteredSlots = slots.filter(s =>
                    s.group === S.currentPosFilter ||
                    (s.group === '지명타자' && (S.currentPosFilter === '내야수' || S.currentPosFilter === '외야수'))
                );
            }
            filteredSlots.forEach(slot => {
                if (slot.player && matchSearch(slot.player)) {
                    rows.push(buildPlayerRowHTML(slot.player, slot));
                } else if (!slot.player && S.currentPosFilter !== 'ALL' && S.currentPosFilter !== '1군') {
                    rows.push(`
                        <tr class="empty-slot-row">
                            <td><span class="slot-badge slot-backup">${slot.role}</span> <b style="color:#e11d48;">${slot.name}</b></td>
                            <td>${slot.pos}</td>
                            <td colspan="10" style="text-align:left; color:#e11d48; font-weight:700;">⚠️ 공란 슬롯 — 2군에서 선수를 콜업하세요.</td>
                        </tr>
                    `);
                }
            });

            if (S.currentPosFilter === 'ALL') {
                const t2 = myRoster.filter(p => p.tier === 2 && matchSearch(p)).sort(sorter);
                if (t2.length > 0) {
                    rows.push(`<tr class="section-divider-row"><td colspan="12">👥 2군 육성 선수단 (${t2.length}명)</td></tr>`);
                    t2.forEach(p => rows.push(buildPlayerRowHTML(p, null)));
                }
            }
        }

        tbody.innerHTML = rows.join('') || `<tr><td colspan="12" style="padding:22px; color:var(--text-muted);">표시할 선수가 없습니다.</td></tr>`;
    }

    // ─── Enhanced WAR Leaderboard (Dedicated Tab + Season Summary) ───
    function collectAllPlayersForWar() {
        const list = [];
        C.KBO_TEAMS.forEach(team => {
            (S.allTeamRosters[team] || []).forEach(p => {
                if (p.tier === 1) list.push({ ...p, currentTeam: team });
            });
        });
        return list;
    }

    function renderWarRankings() {
        const tbody = $('war-rank-list');
        const miniTbody = $('season-war-mini-list');
        const teamSel = $('war-team-filter');

        // Populate team filter options once/safely
        if (teamSel && teamSel.options.length <= 1) {
            teamSel.innerHTML = `<option value="ALL">전체 구단</option>` +
                C.KBO_TEAMS.map(t => `<option value="${U.escHTML(t)}">${U.escHTML(t)}</option>`).join('');
            teamSel.value = S.warViewTeam;
        }

        const all = collectAllPlayersForWar();

        // Compact TOP 10 in Season Tab
        if (miniTbody) {
            const top10 = [...all].sort((a, b) => (b.warSeasonRaw || 0) - (a.warSeasonRaw || 0)).slice(0, 10);
            const maxS = Math.max(2, ...top10.map(p => Math.abs(p.warSeasonRaw || 0)));
            miniTbody.innerHTML = top10.map((p, idx) => {
                const rank = idx === 0 ? '🥇1위' : idx === 1 ? '🥈2위' : idx === 2 ? '🥉3위' : `${idx + 1}위`;
                return `
                    <tr class="player-row-clickable ${p.currentTeam === S.myTeamName ? 'my-team-row' : ''}" ondblclick="BGM.UI.openPlayerBioModal('${p.id}')">
                        <td>${rank}</td>
                        <td>${U.escHTML(p.position)}</td>
                        <td style="text-align:left;"><b>${U.escHTML(p.name)}</b>${CH.getPlayerBadgesHTML(p)}</td>
                        <td>${U.escHTML(p.currentTeam)}</td>
                        <td>${CH.getGradeBadgeHTML(p.current)} <span class="exp-pill exp-lv-${U.getExpInfo(p.exp).tier}">Lv.${p.expLevel}</span></td>
                        <td>${CH.getWarStackedBarHTML(p.warSeason, p.warExpSeason, maxS)}</td>
                        <td><b>${(Number(p.warCareer) || 0).toFixed(1)}</b></td>
                    </tr>
                `;
            }).join('') || `<tr><td colspan="7" style="padding:16px; color:var(--text-muted);">아직 집계된 WAR 기록이 없습니다.</td></tr>`;
        }

        if (!tbody) return;

        // Full WAR Leaderboard Tab
        let filtered = all;
        if (S.warViewPos === 'pitcher') filtered = filtered.filter(p => p.position === '선발' || p.position === '불펜');
        else if (S.warViewPos === 'batter') filtered = filtered.filter(p => p.position === '포수' || p.position === '내야수' || p.position === '외야수');

        if (S.warViewTeam !== 'ALL') filtered = filtered.filter(p => p.currentTeam === S.warViewTeam);

        const q = (S.warViewSearch || '').trim().toLowerCase();
        if (q) filtered = filtered.filter(p => p.name.toLowerCase().includes(q) || p.currentTeam.toLowerCase().includes(q));

        const getMetric = p => {
            if (S.warViewMetric === 'career') return Number(p.warCareerRaw) || 0;
            if (S.warViewMetric === 'exp') return Number(p.warExpSeasonRaw) || 0;
            return Number(p.warSeasonRaw) || 0;
        };

        filtered.sort((a, b) => getMetric(b) - getMetric(a));
        const shown = filtered.slice(0, S.warViewLimit || 30);

        const maxScale = Math.max(
            2,
            ...shown.map(p => Math.abs(S.warViewMetric === 'career' ? (p.warCareer || 0) : (p.warSeason || 0)))
        );

        // Update WAR summary KPIs
        const kpiBox = $('war-kpi-grid');
        if (kpiBox) {
            const topP = all.filter(p => p.position === '선발' || p.position === '불펜').sort((a, b) => (b.warSeasonRaw || 0) - (a.warSeasonRaw || 0))[0];
            const topB = all.filter(p => p.position === '포수' || p.position === '내야수' || p.position === '외야수').sort((a, b) => (b.warSeasonRaw || 0) - (a.warSeasonRaw || 0))[0];
            const topVet = [...all].sort((a, b) => (b.warExpSeasonRaw || 0) - (a.warExpSeasonRaw || 0))[0];
            const myWar = all.filter(p => p.currentTeam === S.myTeamName).reduce((s, p) => s + (p.warSeasonRaw || 0), 0);
            kpiBox.innerHTML = `
                <div class="kpi-card">
                    <div class="kpi-label">⚾ 투수 WAR 1위</div>
                    <div class="kpi-value" style="font-size:1rem;">${topP ? `${U.escHTML(topP.name)} (${topP.warSeason.toFixed(1)})` : '-'}</div>
                    <div class="kpi-sub">${topP ? `${U.escHTML(topP.currentTeam)} · Lv.${topP.expLevel}` : '시즌 진행 필요'}</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-label">🏏 타자 WAR 1위</div>
                    <div class="kpi-value" style="font-size:1rem;">${topB ? `${U.escHTML(topB.name)} (${topB.warSeason.toFixed(1)})` : '-'}</div>
                    <div class="kpi-sub">${topB ? `${U.escHTML(topB.currentTeam)} · Lv.${topB.expLevel}` : '시즌 진행 필요'}</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-label">⭐ 노련함(EXP) WAR 1위</div>
                    <div class="kpi-value" style="font-size:1rem; color:var(--accent-gold);">${topVet ? `${U.escHTML(topVet.name)} (+${topVet.warExpSeason.toFixed(1)})` : '-'}</div>
                    <div class="kpi-sub">${topVet ? `${U.escHTML(topVet.currentTeam)} · Lv.${topVet.expLevel}` : '경험치 누적 중'}</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-label">🏠 내 구단 시즌 WAR 합계</div>
                    <div class="kpi-value" style="color:var(--accent-blue);">${myWar.toFixed(1)}</div>
                    <div class="kpi-sub">${U.escHTML(S.myTeamName)} 1군 기준</div>
                </div>
            `;
        }

        if (shown.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" style="padding:22px; color:var(--text-muted);">조건에 맞는 선수가 없습니다.</td></tr>`;
            return;
        }

        tbody.innerHTML = shown.map((p, idx) => {
            const rank = idx === 0 ? '🥇 1' : idx === 1 ? '🥈 2' : idx === 2 ? '🥉 3' : `${idx + 1}`;
            const isCareer = S.warViewMetric === 'career';
            const totW = isCareer ? p.warCareer : p.warSeason;
            const expW = isCareer ? p.warExpCareer : p.warExpSeason;
            const info = U.getExpInfo(p.exp);
            return `
                <tr class="player-row-clickable ${p.currentTeam === S.myTeamName ? 'my-team-row' : ''}" ondblclick="BGM.UI.openPlayerBioModal('${p.id}')">
                    <td><b>${rank}</b></td>
                    <td>${U.escHTML(p.position)}</td>
                    <td style="text-align:left; white-space:nowrap;"><b>${U.escHTML(p.name)}</b>${CH.getPlayerBadgesHTML(p)}</td>
                    <td>${U.escHTML(p.currentTeam)}</td>
                    <td>${CH.getGradeBadgeHTML(p.current)}</td>
                    <td><span class="exp-pill exp-lv-${info.tier}">Lv.${info.level}</span> <span class="exp-bonus-text">+${info.bonus.toFixed(2)}</span></td>
                    <td>${CH.getWarStackedBarHTML(totW, expW, maxScale)}</td>
                    <td><b>${(isCareer ? p.warSeason : p.warCareer).toFixed(1)}</b></td>
                </tr>
            `;
        }).join('');
    }

    // ─── Standings & Season ─────────────────────────────────────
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
            const expTag = (t.expBonus || 0) > 0 ? `<div style="font-size:0.68rem; color:#b45309;">Lv.${(t.avgExpLv || 1).toFixed(1)} (+${(t.expBonus || 0).toFixed(2)})</div>` : '';
            return `
                <tr class="${isMy ? 'my-team-row' : ''}">
                    <td><b>${idx + 1}</b></td>
                    <td><b>${U.escHTML(t.name)}</b></td>
                    <td>${U.escHTML(t.gmInfo || '컴퓨터 AI')}${lcLabel}</td>
                    <td>${CH.getGradeBadgeHTML(t.powerNum)}${expTag}</td>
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
        setDisabled('trade-btn-1', p !== 'TRADE_1');
        setDisabled('sim-q2-btn', p !== 'TRADE_1');
        setDisabled('trade-btn-2', p !== 'TRADE_2');
        setDisabled('sim-q3-btn', p !== 'TRADE_2');
        setDisabled('trade-btn-3', p !== 'TRADE_3');
        setDisabled('sim-q4-btn', p !== 'TRADE_3');
        setDisabled('ps-btn', !(p === 'PS_READY' || p === 'PS_IN_PROGRESS'));
        setDisabled('next-year-btn', p !== 'OFFSEASON_READY');
        setDisabled('start-new-season-btn', p !== 'OFFSEASON');

        const descMap = {
            Q1_READY: ['1분기 준비 중 (1~36G)', '1분기 진행 버튼을 눌러 시즌을 개막하세요.'],
            TRADE_1: ['1분기 완료 · 트레이드 기간', '트레이드를 검토하거나 2분기를 진행하세요.'],
            TRADE_2: ['2분기 완료 · 트레이드 기간', '트레이드를 검토하거나 3분기를 진행하세요.'],
            TRADE_3: ['3분기 완료 · 트레이드 마감', '마지막 트레이드 점검 후 4분기를 진행하세요.'],
            PS_READY: ['정규시즌(144G) 종료', '포스트시즌 개막 버튼을 눌러 가을야구를 시작하세요.'],
            PS_IN_PROGRESS: [`${C.ROUND_NAMES[S.psData.currentRound] || '포스트시즌'} 진행 중`, `${S.psData.teamA?.name || ''} ${S.psData.winsA}승 vs ${S.psData.teamB?.name || ''} ${S.psData.winsB}승`],
            OFFSEASON_READY: ['한국시리즈 종료', '오프시즌 진입 버튼을 눌러 재계약과 드래프트를 진행하세요.'],
            OFFSEASON: ['오프시즌 진행 중', '재계약 및 신인 드래프트 후 다음 시즌을 개막하세요.']
        };
        const [title, desc] = descMap[p] || [p, ''];
        const titleEl = $('banner-phase-title');
        const descEl = $('banner-phase-desc');
        const pwEl = $('banner-power-line');
        if (titleEl) titleEl.textContent = `📌 현재 단계: ${title}`;
        if (descEl) descEl.textContent = desc;
        if (pwEl) {
            const pw = E.calculateTeamPowerBreakdown(E.getMyRoster());
            pwEl.innerHTML = `내 팀 전력: <b>${pw.overallGrade} (${pw.overallNum.toFixed(2)})</b> = 순수 능력 ${pw.rawOverallNum.toFixed(2)} + <b style="color:#fbbf24;">노련함 +${pw.expBonusOverall.toFixed(2)} (평균 Lv.${pw.avgExpLevel.toFixed(1)})</b>`;
        }

        const readyList = $('season-ready-status-list');
        if (readyList) {
            const humans = S.playersInRoom.length > 0 ? S.playersInRoom : [{ name: S.myGMName, teamName: S.myTeamName, isSeasonReady: S.mySeasonReady }];
            readyList.innerHTML = humans.map(h =>
                `<span class="ready-chip ${h.isSeasonReady ? 'ready' : ''}">${U.escHTML(h.name)}(${U.escHTML(h.teamName)}): ${h.isSeasonReady ? '⭕ 준비' : '❌ 대기'}</span>`
            ).join('');
        }
    }

    // ─── Market Tab ─────────────────────────────────────────────
    function renderMarket() {
        const tbody = $('market-list');
        if (!tbody) return;
        const type = S.currentMarketType;
        const pool = (S.marketPool && S.marketPool[type]) || [];
        const turnTeam = E.getMarketTurnTeam(type);
        const isMyTurn = !turnTeam || turnTeam === S.myTeamName || S.isSingleMode;

        const orderText = $('foreign-order-text');
        if (orderText) {
            const order = E.marketHumanOrder();
            orderText.innerHTML = `현재 차례: <b>${turnTeam ? U.escHTML(turnTeam) : '영입 종료'}</b> | 순서: ${order.map(t => t === turnTeam ? `<b style="color:var(--accent-blue);">[${U.escHTML(t)}]</b>` : U.escHTML(t)).join(' → ')}`;
        }
        const passBtn = $('market-pass-btn');
        if (passBtn) passBtn.disabled = !isMyTurn || !turnTeam;

        if (pool.length === 0) {
            tbody.innerHTML = `<tr><td colspan="9" style="padding:20px; color:var(--text-muted);">현재 영입 가능한 선수가 없습니다.</td></tr>`;
            return;
        }
        tbody.innerHTML = pool.map(p => `
            <tr class="player-row-clickable" ondblclick="BGM.UI.openPlayerBioModal('${p.id}')">
                <td><b>${U.escHTML(p.position)}</b></td>
                <td style="text-align:left;"><b>${U.escHTML(p.name)}</b>${CH.getPlayerBadgesHTML(p)}</td>
                <td>${p.age}세</td>
                <td>${CH.getGradeBadgeHTML(p.current)}</td>
                <td>${CH.getExpCellHTML(p)}</td>
                <td>${CH.getGradeBadgeHTML(p.potential)}</td>
                <td><b>${p.salary}억</b></td>
                <td>${p.contractYears}년</td>
                <td><button class="btn btn-xs btn-success" ${isMyTurn ? '' : 'disabled'} onclick="BGM.App.signMarketPlayer('${p.id}')">영입</button></td>
            </tr>
        `).join('');
    }

    // ─── AI Trade Tab ───────────────────────────────────────────
    function renderTradeBlock() {
        const container = $('trade-block-container');
        if (!container) return;
        const proposals = S.tradeProposalsMap[S.myTeamName] || [];
        if (proposals.length === 0) {
            container.innerHTML = `<div class="notice-box" style="text-align:center; padding:26px;">분기 진행(36G, 72G, 108G) 완료 시 AI 구단 트레이드 제안서가 도착합니다.</div>`;
            return;
        }
        container.innerHTML = `<div class="card-grid">` + proposals.map(tr => `
            <div class="trade-card">
                <div class="trade-card-header">
                    <span>🤝 ${U.escHTML(tr.fromTeam)} 제안</span>
                    <span class="tag-badge ${tr.status === 'PENDING' ? 'tag-foreign' : tr.status === 'ACCEPTED' ? 'tag-legend' : 'tag-toxic'}">${tr.status === 'PENDING' ? '대기' : tr.status === 'ACCEPTED' ? '수락됨' : '거절됨'}</span>
                </div>
                <div class="trade-box">
                    <div style="font-size:0.72rem; color:var(--accent-red); font-weight:800;">보내는 선수 (가치 ${tr.giveVal})</div>
                    <b>${U.escHTML(tr.give.name)}</b> (${tr.give.position}, ${tr.give.age}세) ${CH.getGradeBadgeHTML(tr.give.current)} <span class="exp-pill exp-lv-${U.getExpInfo(tr.give.exp).tier}">Lv.${tr.give.expLevel || 1}</span>
                </div>
                <div class="trade-box" style="background:#eff6ff; border-color:#bfdbfe;">
                    <div style="font-size:0.72rem; color:var(--accent-blue); font-weight:800;">받는 선수 (가치 ${tr.receiveVal})</div>
                    <b>${U.escHTML(tr.receive.name)}</b> (${tr.receive.position}, ${tr.receive.age}세) ${CH.getGradeBadgeHTML(tr.receive.current)} <span class="exp-pill exp-lv-${U.getExpInfo(tr.receive.exp).tier}">Lv.${tr.receive.expLevel || 1}</span>
                </div>
                <div style="display:flex; gap:6px; justify-content:flex-end;">
                    <button class="btn btn-sm btn-success" ${tr.status === 'PENDING' ? '' : 'disabled'} onclick="BGM.App.acceptTrade('${tr.id}')">수락</button>
                    <button class="btn btn-sm btn-danger" ${tr.status === 'PENDING' ? '' : 'disabled'} onclick="BGM.App.declineTrade('${tr.id}')">거절</button>
                </div>
            </div>
        `).join('') + `</div>`;
    }

    // ─── My Player Trade Block ──────────────────────────────────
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
                    <td>${p.tier === 1 ? '1군' : '2군'}</td>
                    <td>${U.escHTML(p.position)}</td>
                    <td style="text-align:left;"><b>${U.escHTML(p.name)}</b></td>
                    <td>${p.age}</td>
                    <td>${CH.getGradeBadgeHTML(p.current)}</td>
                    <td>Lv.${p.expLevel}</td>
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
            offersBox.innerHTML = `<div class="notice-box" style="text-align:center; padding:32px;">👈 왼쪽에서 트레이드 시장에 내놓을 선수를 선택하세요.</div>`;
            return;
        }
        if (banner) {
            banner.style.display = 'block';
            $('my-trade-selected-info').innerHTML = `선택 선수: <b>${U.escHTML(sel.name)}</b> (${sel.position}, ${sel.age}세, ${CH.getGradeBadgeHTML(sel.current)}, Lv.${sel.expLevel}) · 산정 가치 <b>${E.calculateTradeValue(sel)}</b>`;
        }

        const offers = S.currentTradeBlockOffers || [];
        offersBox.innerHTML = offers.map((o, idx) => `
            <div class="trade-card" style="margin-bottom:8px;">
                <div class="trade-card-header">
                    <span>🏢 ${U.escHTML(o.team)} 오퍼</span>
                    <span style="font-size:0.78rem; color:${o.fairness >= 95 ? 'var(--accent-green)' : 'var(--accent-gold)'};">가치 ${o.totalValue} (${o.fairness}%)</span>
                </div>
                <div style="font-size:0.82rem;">
                    ${o.players.map(p => `• <b>${U.escHTML(p.name)}</b> (${p.position}, ${p.age}세) ${CH.getGradeBadgeHTML(p.current)} <span class="exp-pill exp-lv-${U.getExpInfo(p.exp).tier}">Lv.${p.expLevel}</span> ${p.salary}억/${p.contractYears}년`).join('<br>')}
                </div>
                <div style="text-align:right;">
                    <button class="btn btn-sm btn-success" ${used ? 'disabled' : ''} onclick="BGM.App.acceptTradeBlockOffer(${idx})">이 오퍼 체결</button>
                </div>
            </div>
        `).join('');
    }

    // ─── Offseason Tab ──────────────────────────────────────────
    function renderOffseason() {
        const postBox = $('posting-requests-container');
        const cands = S.postingCandidatesMap[S.myTeamName] || [];
        if (postBox) {
            if (cands.length === 0) {
                postBox.innerHTML = `<div class="notice-box">현재 해외 포스팅을 요청한 선수가 없습니다.</div>`;
            } else {
                postBox.innerHTML = cands.map(p => `
                    <div class="trade-card" style="margin-bottom:8px; flex-direction:row; justify-content:space-between; align-items:center; flex-wrap:wrap;">
                        <div><b>✈️ ${U.escHTML(p.name)}</b> (${p.position}, ${p.age}세) ${CH.getGradeBadgeHTML(p.current)} <span class="exp-pill exp-lv-${U.getExpInfo(p.exp).tier}">Lv.${p.expLevel}</span></div>
                        <div style="display:flex; gap:6px;">
                            <button class="btn btn-sm btn-success" onclick="BGM.App.handlePosting('${p.id}', true)">승인</button>
                            <button class="btn btn-sm btn-danger" onclick="BGM.App.handlePosting('${p.id}', false)">거절</button>
                        </div>
                    </div>
                `).join('');
            }
        }

        const resignBody = $('resign-list');
        if (resignBody) {
            const list = S.resignCandidatesMap[S.myTeamName] || [];
            if (list.length === 0) {
                resignBody.innerHTML = `<tr><td colspan="6" style="padding:18px; color:var(--text-muted);">만료 예정 선수가 없습니다.</td></tr>`;
            } else {
                resignBody.innerHTML = list.map(c => `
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
        }

        const draftStatus = $('draft-picks-status');
        const turnTeam = E.getCurrentDraftTurnTeam();
        const isMyTurn = !turnTeam || turnTeam === S.myTeamName || S.isSingleMode;
        if (draftStatus) {
            draftStatus.innerHTML = `현재 지명 차례: <b>${turnTeam ? U.escHTML(turnTeam) : '드래프트 종료'}</b> | 내 지명: <b>${S.draftPicksCountMap[S.myTeamName] || 0}/5</b>`;
        }
        const passBtn = $('draft-pass-btn');
        if (passBtn) passBtn.disabled = !isMyTurn || S.phase !== 'OFFSEASON';

        const draftBody = $('draft-list');
        if (draftBody) {
            if (S.draftPool.length === 0) {
                draftBody.innerHTML = `<tr><td colspan="7" style="padding:18px; color:var(--text-muted);">오프시즌 진입 시 신인 드래프트 풀이 생성됩니다.</td></tr>`;
            } else {
                draftBody.innerHTML = S.draftPool.map(p => `
                    <tr class="player-row-clickable" ondblclick="BGM.UI.openPlayerBioModal('${p.id}')">
                        <td>${U.escHTML(p.position)}</td>
                        <td style="text-align:left;"><b>${U.escHTML(p.name)}</b>${CH.getPlayerBadgesHTML(p)}</td>
                        <td>${p.age}세</td>
                        <td>${CH.getGradeBadgeHTML(p.current)}</td>
                        <td>${CH.getGradeBadgeHTML(p.potential)}</td>
                        <td>${p.salary}억</td>
                        <td><button class="btn btn-xs btn-success" ${isMyTurn && S.phase === 'OFFSEASON' ? '' : 'disabled'} onclick="BGM.App.pickDraft('${p.id}')">지명</button></td>
                    </tr>
                `).join('');
            }
        }
    }

    // ─── History Tab ────────────────────────────────────────────
    function renderHistory() {
        const sView = $('history-seasons-view');
        const stView = $('history-stats-view');
        const hView = $('history-hof-view');
        if (sView) sView.style.display = S.historySubTab === 'seasons' ? 'block' : 'none';
        if (stView) stView.style.display = S.historySubTab === 'stats' ? 'block' : 'none';
        if (hView) hView.style.display = S.historySubTab === 'hof' ? 'block' : 'none';

        $('hist-btn-seasons')?.classList.toggle('active', S.historySubTab === 'seasons');
        $('hist-btn-stats')?.classList.toggle('active', S.historySubTab === 'stats');
        $('hist-btn-hof')?.classList.toggle('active', S.historySubTab === 'hof');

        // Seasons view
        const sCont = $('history-seasons-container');
        if (sCont) {
            if (S.seasonHistory.length === 0) {
                sCont.innerHTML = `<div class="notice-box" style="text-align:center; padding:26px;">아직 완료된 시즌 기록이 없습니다.</div>`;
            } else {
                const byYear = {};
                S.seasonHistory.forEach(h => {
                    if (!byYear[h.year]) byYear[h.year] = [];
                    byYear[h.year].push(h);
                });
                const years = Object.keys(byYear).sort((a, b) => Number(b) - Number(a));
                sCont.innerHTML = years.map(yr => {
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

        // Team stats view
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

        // HOF / Retired / MLB
        const legBox = $('hof-legacy-bonuses-box');
        if (legBox) {
            const lb = E.getTeamLegacyBonuses(S.myTeamName);
            legBox.innerHTML = `🏛️ <b>${U.escHTML(S.myTeamName)} 구단 레거시 보너스</b>: 영구결번 ${lb.retiredCount}명 · 명예의 전당 ${lb.hofCount}명 · MLB 배출 ${lb.mlbCount}명 → <b>샐러리캡 +${lb.capBonus.toFixed(1)}억</b> · 유망주 성장 <b>+${Math.round(lb.growthBonus * 100)}%</b> · 단장 EXP <b>+${lb.expBonus}</b>`;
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
                        <div style="font-size:0.78rem; margin-top:4px;">${x.teamWar != null ? `팀 누적 WAR: <b>${Number(x.teamWar).toFixed(1)}</b>` : `진출 구단: <b>${U.escHTML(x.club || 'MLB')}</b>`} · ${x.year}년</div>
                    </div>
                `).join('');
        };

        renderCards('hof-retired-list', retired, 'retired', '아직 영구결번 선수가 없습니다. (팀 누적 WAR 100+)');
        renderCards('hof-hall-list', hof, 'hall', '아직 명예의 전당 헌액 선수가 없습니다. (팀 누적 WAR 50+)');
        renderCards('hof-mlb-list', mlb, 'mlb', '아직 MLB 진출 선수가 없습니다.');
    }

    // ─── Player Bio PIP Modal ───────────────────────────────────
    function openPlayerBioModal(playerId) {
        const found = E.findPlayerById(playerId);
        if (!found) return;
        const p = found.player;
        const info = U.getExpInfo(p.exp);
        const eff = U.getEffectiveRating(p);

        $('bio-header-title').innerHTML = `📜 <b>${U.escHTML(p.name)}</b> 상세 리포트`;

        const teamHistoryHTML = (p.teamHistory || []).map(h =>
            `${h.startYear}${h.endYear !== h.startYear ? `~${h.endYear}` : ''} ${U.escHTML(h.team)}`
        ).join(' → ') || '기록 없음';

        const champsHTML = (p.championships || []).length > 0
            ? (p.championships || []).map(c => `<span class="tag-badge tag-legend">🏆 ${U.escHTML(c)}</span>`).join(' ')
            : '아직 우승 경력 없음';

        const recentGrowth = (p.growthHistory || []).slice(-5).reverse().map(g =>
            `<div style="font-size:0.76rem; padding:3px 0; border-bottom:1px dashed #e2e8f0;">${g.year} Q${g.qNum}: ${U.valToGrade(g.oldCurr)} → <b>${U.valToGrade(g.newCurr)}</b> <span style="color:var(--text-muted);">(${U.escHTML(g.reason)})</span></div>`
        ).join('') || `<div style="font-size:0.76rem; color:var(--text-muted);">아직 기량 변동 기록이 없습니다.</div>`;

        $('bio-pip-body').innerHTML = `
            <div class="bio-card-section" style="background:#eff6ff; border-color:#bfdbfe;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <div>
                        <b style="font-size:1.1rem;">${U.escHTML(p.name)}</b> ${CH.getPlayerBadgesHTML(p)}
                        ${found.team === S.myTeamName ? `<button class="btn btn-xs btn-outline" style="margin-left:6px;" onclick="BGM.App.renamePlayer('${p.id}')">✏️ 이름 변경</button>` : ''}
                        <div style="font-size:0.78rem; color:var(--text-muted); margin-top:3px;">
                            ${U.escHTML(p.position)} | ${p.age}세 | 연봉 <b>${p.salary}억</b> | 계약 <b>${p.contractYears}년</b> | 근속 ${p.teamTenure || 1}년
                        </div>
                    </div>
                    <div style="display:flex; gap:10px; align-items:center;">
                        <div style="text-align:center;"><div style="font-size:0.68rem; color:var(--text-muted);">순수 능력</div>${CH.getGradeBadgeHTML(p.current)}</div>
                        <div style="text-align:center;"><div style="font-size:0.68rem; color:#b45309;">실효 기량</div>${CH.getGradeBadgeHTML(eff)}</div>
                        <div style="text-align:center;"><div style="font-size:0.68rem; color:var(--text-muted);">잠재력</div>${CH.getGradeBadgeHTML(p.potential)}</div>
                    </div>
                </div>
            </div>

            <div class="bio-card-section" style="background:#fffbeb; border-color:#fde68a;">
                <div class="bio-card-title">
                    <span>⭐ 경험치(EXP) & 노련함</span>
                    <span style="color:#b45309;">Lv.${info.level} ${U.escHTML(info.title)} (+${info.bonus.toFixed(2)} 보정)</span>
                </div>
                <div style="height:8px; background:#fef3c7; border-radius:999px; overflow:hidden; margin-bottom:5px;">
                    <div style="height:100%; width:${info.progressPct}%; background:linear-gradient(90deg, #f59e0b, #ea580c);"></div>
                </div>
                <div style="font-size:0.76rem; color:#78350f;">
                    누적 EXP: <b>${info.exp}</b>${info.nextExp ? ` / 다음 레벨 ${info.nextExp} (${info.progressPct}%)` : ' (최고 레벨 MAX)'} · 이번 시즌 +${p.expSeason || 0} EXP
                </div>
            </div>

            <div class="bio-card-section">
                <div class="bio-card-title">
                    <span>📊 연도별 WAR (능력치 vs 노련함)</span>
                    <span>시즌 <b>${(p.warSeason || 0).toFixed(1)}</b> · 통산 <b>${(p.warCareer || 0).toFixed(1)}</b> (노련 +${(p.warExpCareer || 0).toFixed(1)})</span>
                </div>
                ${CH.renderWARChartSVG(p)}
            </div>

            <div class="bio-card-section">
                <div class="bio-card-title"><span>📈 기량 추이</span></div>
                ${CH.renderLineChartSVG(p.yearlyStats, 'current', '연도별 순수 기량 변화', '#2563eb', 1, 15, true)}
            </div>

            <div class="bio-card-section">
                <div class="bio-card-title"><span>📜 소속 이력 & 우승 경력</span></div>
                <div style="font-size:0.78rem; margin-bottom:4px;"><b>구단:</b> ${teamHistoryHTML}</div>
                <div style="font-size:0.78rem;"><b>우승:</b> ${champsHTML}</div>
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

    // ─── Floating PIP Dashboard ─────────────────────────────────
    function renderPipUI() {
        const sel = $('pip-team-select');
        if (sel && sel.options.length === 0) {
            sel.innerHTML = C.KBO_TEAMS.map(t => `<option value="${U.escHTML(t)}">${U.escHTML(t)}</option>`).join('');
            sel.value = S.myTeamName;
        }
        const team = (sel && sel.value) || S.myTeamName;
        const lineupBox = $('pip-lineup-container');
        if (lineupBox) {
            const slots = E.assignLineupSlotsForRoster(S.allTeamRosters[team] || []).filter(s => s.player);
            lineupBox.innerHTML = slots.map(s =>
                `<div style="display:flex; justify-content:space-between; padding:3px 4px; border-bottom:1px solid #f1f5f9;">
                    <span><b>${s.name}</b> ${U.escHTML(s.player.name)} <small style="color:#b45309;">Lv.${s.player.expLevel}</small></span>
                    <span>${CH.getGradeBadgeHTML(s.player.current)}</span>
                </div>`
            ).join('');
        }
    }

    // ─── Master UI Update ───────────────────────────────────────
    function updateUI() {
        renderHeader();
        renderRoster();
        renderStandings();
        renderSeasonControls();
        renderWarRankings();
        renderMarket();
        renderTradeBlock();
        renderMyTradeBlock();
        renderOffseason();
        renderHistory();
        renderPipUI();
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
        renderPipUI,
        openPlayerBioModal,
        closePlayerBioModal,
        updateUI
    };
})(window);
