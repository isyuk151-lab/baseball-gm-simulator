/* KBO GM Simulator v3.0 - Badges, Bars & SVG Charts */
(function (root) {
    const C = root.BGM.C;
    const U = root.BGM.U;
    const S = root.BGM.State;
    const RULES = root.BGM.Rules;

    function getGradeBadgeHTML(valOrStr) {
        const gStr = typeof valOrStr === 'number' ? U.valToGrade(valOrStr) : (valOrStr || '?');
        const bg = C.GRADE_COLORS[gStr] || '#64748b';
        return `<span class="grade-badge" style="background:${bg};">${U.escHTML(gStr)}</span>`;
    }

    function getPlayerBadgesHTML(p, teamName = '') {
        if (!p) return '';
        const tags = [];
        if (p.isLegend) tags.push(`<span title="스타/별선수" style="margin-left:3px; font-size:0.82rem;">⭐</span>`);
        if (p.isStarAwakened) tags.push(`<span class="tag-badge star-awakened-badge" title="신인 드래프트에서 스타로 각성">⭐ 각성</span>`);
        if (p.ggWins > 0) tags.push(`<span class="tag-badge tag-legend" title="골든글러브 ${p.ggWins}회 수상">🧤${p.ggWins > 1 ? p.ggWins : ''}</span>`);
        const isRetiredByTeam = teamName && ((S.teamHallOfFameMap[teamName]?.retiredNumbers || []).some(x => x.id === p.id));
        if (isRetiredByTeam) tags.push(`<span class="tag-badge tag-legend" title="${U.escHTML(teamName)} 구단 영구결번">영구결번</span>`);
        const badgeTeam = teamName || p.currentTeam || C.KBO_TEAMS.find(team => (S.allTeamRosters[team] || []).some(player => player.id === p.id));
        const isHomegrown = p.homegrownTeamName
            ? p.homegrownTeamName === badgeTeam
            : !!badgeTeam && (Number(p.teamTenure) || 1) >= RULES.HOMEGROWN.minimumTeamTenure;
        if (isHomegrown) tags.push(`<span class="tag-badge tag-legend" title="성골을 획득한 구단 소속">성골</span>`);
        if (p.isForeign) tags.push(`<span class="tag-badge tag-foreign">용병</span>`);
        if (p.isFA && !p.isInternalFA) tags.push(`<span class="tag-badge tag-fa">FA</span>`);
        if (p.isIndy) tags.push(`<span class="tag-badge tag-indy">🌿독립</span>`);
        if (p.hasMLBBadge) tags.push(`<span class="tag-badge tag-mlb">✈️MLB</span>`);
        if (p.isToxic) tags.push(`<span class="tag-badge tag-toxic">먹튀</span>`);
        return tags.join('');
    }

    function getExpCellHTML(p) {
        const info = U.getExpInfo(p.exp);
        const role = getExpRoleLabel(info.level);
        const title = `${info.title} · 누적 EXP ${info.exp}`;
        return `<span class="exp-pill exp-lv-${info.tier}" title="${U.escHTML(title)}">${role}</span>`;
    }

    function getExpRoleLabel(level) {
        const lv = Number(level) || 1;
        return lv <= 3 ? '루키' : lv <= 5 ? '준주전' : lv <= 7 ? '주전' : '베테랑';
    }

    function getEffectiveRatingCellHTML(p) {
        const info = U.getExpInfo(p.exp);
        const eff = U.round2(U.clamp((Number(p.current) || 1) + info.bonus, 1, 16.5));
        const hasDiff = info.bonus >= 0.01;
        return `
            <div style="display:flex; flex-direction:column; align-items:center; gap:2px;">
                <div>${getGradeBadgeHTML(eff)}</div>
                <span style="font-size:0.68rem; color:${hasDiff ? '#b45309' : 'var(--text-muted)'}; font-weight:700;">
                    ${eff.toFixed(2)} ${hasDiff ? `(${p.current}+${info.bonus.toFixed(2)})` : ''}
                </span>
            </div>
        `;
    }

    function getWarStackedBarHTML(totalWar, expWar, maxScale) {
        const scale = Math.max(1, maxScale || 6);
        const total = Number(totalWar) || 0;
        const expPart = Math.max(0, Number(expWar) || 0);
        const abilityPart = Math.max(0, total - expPart);

        if (total < 0) {
            const w = U.clamp((Math.abs(total) / scale) * 100, 4, 100);
            return `
                <div class="war-cell-wrap">
                    <div class="war-numbers">
                        <span class="war-neg-num">${total.toFixed(1)}</span>
                        <span class="war-exp-part">노련 +${expPart.toFixed(1)}</span>
                    </div>
                    <div class="war-bar-track">
                        <div class="war-bar-neg" style="width:${w.toFixed(1)}%;"></div>
                    </div>
                </div>
            `;
        }

        const abW = U.clamp((abilityPart / scale) * 100, 0, 100);
        const exW = U.clamp((expPart / scale) * 100, 0, Math.max(0, 100 - abW));

        return `
            <div class="war-cell-wrap">
                <div class="war-numbers">
                    <span class="war-main-num">${total.toFixed(1)}</span>
                    <span class="war-exp-part">능력 ${abilityPart.toFixed(1)} + 노련 ${expPart.toFixed(1)}</span>
                </div>
                <div class="war-bar-track" title="파랑: 능력치 WAR ${abilityPart.toFixed(2)} / 주황: 노련함 EXP WAR ${expPart.toFixed(2)}">
                    <div class="war-bar-ability" style="width:${abW.toFixed(1)}%;"></div>
                    <div class="war-bar-exp" style="width:${exW.toFixed(1)}%;"></div>
                </div>
            </div>
        `;
    }

    function renderWARChartSVG(p) {
        const seasonWar = Number(p.warSeason) || 0;
        let yearly = (Array.isArray(p.yearlyStats) && p.yearlyStats.length > 0)
            ? p.yearlyStats.slice(-14)
            : [{ year: S.currentYear, war: seasonWar }];

        const segmentsFor = y => Array.isArray(y.teamSegments) && y.teamSegments.length
            ? y.teamSegments
            : [{ team: y.team || '', war: Number(y.war) || 0 }];
        const maxVal = Math.max(3, ...yearly.map(y => Math.max(Math.abs(Number(y.war) || 0), segmentsFor(y).reduce((sum, s) => sum + Math.abs(Number(s.war) || 0), 0))), Math.abs(seasonWar));
        const chartW = Math.max(320, yearly.length * 36 + 44);
        const chartH = 86;
        const zeroY = 58;
        const maxBarH = 42;
        const barW = Math.min(24, Math.max(14, Math.floor((chartW - 50) / Math.max(1, yearly.length)) - 8));
        const colorByTeam = C.TEAM_COLORS;

        const barsSVG = yearly.map((y, idx) => {
            const segments = segmentsFor(y).map(segment => ({ ...segment, war: Number(segment.war) || 0 }));
            const segmentTotal = segments.reduce((sum, segment) => sum + segment.war, 0);
            const annualWar = Number(y.war);
            const val = Number.isFinite(annualWar) ? U.round1(annualWar) : U.round1(segmentTotal);
            if (segments.length) {
                const lastSegment = segments[segments.length - 1];
                lastSegment.war = U.round1(lastSegment.war + val - segmentTotal);
            }
            const x = 36 + idx * (barW + 10);
            const yrLabel = String(y.year || S.currentYear).slice(-2);
            let posY = zeroY, negY = zeroY;
            const pieces = segments.map(segment => {
                const war = Number(segment.war) || 0;
                const h = Math.max(1, Math.round(Math.abs(war) / maxVal * maxBarH));
                const teamColor = colorByTeam[segment.team] || '#64748b';
                const yPos = war >= 0 ? (posY -= h) : negY;
                if (war < 0) negY += h;
                return `<rect x="${x}" y="${yPos}" width="${barW}" height="${h}" rx="2" fill="${teamColor}"><title>${U.escHTML(segment.team || '구단 미상')} · ${yrLabel}년 · ${war.toFixed(1)} WAR</title></rect>`;
            }).join('');
            const labelY = val >= 0 ? Math.max(10, posY - 3) : negY + 10;
            return `${pieces}<text x="${x + barW / 2}" y="${labelY}" text-anchor="middle" font-size="8.5" font-weight="bold" fill="${val < 0 ? '#dc2626' : '#1e3a8a'}">${val.toFixed(1)}</text><text x="${x + barW / 2}" y="${chartH - 6}" text-anchor="middle" font-size="8" fill="#64748b">${yrLabel}</text>`;
        }).join('');
        const usedTeams = [...new Set(yearly.flatMap(y => segmentsFor(y).map(s => s.team).filter(Boolean)))];
        const legend = usedTeams.map(team => `<span style="display:inline-flex;align-items:center;gap:4px;margin:2px 7px 0 0;"><i style="width:9px;height:9px;border-radius:2px;background:${colorByTeam[team] || '#64748b'}"></i>${U.escHTML(team)}</span>`).join('');

        return `
            <div style="background:var(--surface-card); border:1px solid var(--border-color); border-radius:8px; padding:8px; overflow-x:auto;">
                <div style="font-size:.68rem;color:var(--text-muted);margin:0 0 4px 28px;">한 시즌에 여러 구단에서 뛴 경우 구단별 WAR를 색상으로 나눠 쌓았습니다.</div>
                <svg viewBox="0 0 ${chartW} ${chartH}" style="width:100%; min-width:300px; height:${chartH}px;">
                    <line x1="28" y1="${zeroY}" x2="${chartW - 8}" y2="${zeroY}" stroke="#cbd5e1" stroke-width="1"/>
                    <text x="4" y="22" font-size="8" fill="#94a3b8">+${maxVal.toFixed(0)}</text>
                    <text x="14" y="${zeroY + 3}" font-size="8" fill="#94a3b8">0</text>
                    ${barsSVG}
                </svg>
                <div style="font-size:.66rem;color:var(--text-muted);margin-left:28px;">${legend}</div>
            </div>
        `;
    }

    function renderLineChartSVG(dataList, key, title, color, fixedMin, fixedMax, isGrade) {
        if (!Array.isArray(dataList) || dataList.length === 0) {
            return `<div style="font-size:0.78rem; color:var(--text-muted); padding:10px; text-align:center;">아직 데이터가 없습니다.</div>`;
        }
        const width = 300;
        const height = 120;
        const padL = 30;
        const padR = 14;
        const padT = 22;
        const padB = 22;
        const vals = dataList.map(d => Number(d[key]) || 0);
        const minV = fixedMin != null ? fixedMin : Math.min(...vals);
        const maxV = fixedMax != null ? fixedMax : Math.max(minV + 1, ...vals);
        const range = Math.max(0.5, maxV - minV);

        const pts = dataList.map((d, i) => {
            const x = dataList.length === 1
                ? padL + (width - padL - padR) / 2
                : padL + (i / (dataList.length - 1)) * (width - padL - padR);
            const y = height - padB - ((vals[i] - minV) / range) * (height - padT - padB);
            return { x, y, val: vals[i], label: String(d.year || '').slice(-2) };
        });

        const polyline = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
        const dots = pts.map(p => `
            <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2" fill="${color}" stroke="#fff" stroke-width="1"/>
            <text x="${p.x.toFixed(1)}" y="${Math.max(11, p.y - 6).toFixed(1)}" text-anchor="middle" font-size="8" font-weight="bold" fill="${color}">${isGrade ? U.valToGrade(p.val) : p.val.toFixed(1)}</text>
            <text x="${p.x.toFixed(1)}" y="${height - 6}" text-anchor="middle" font-size="7.5" fill="#64748b">${p.label}년</text>
        `).join('');

        return `
            <div style="background:#fff; border:1px solid var(--border-color); border-radius:8px; padding:6px;">
                <svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}">
                    <text x="${width / 2}" y="12" text-anchor="middle" font-size="9.5" font-weight="bold" fill="#334155">${U.escHTML(title)}</text>
                    <line x1="${padL}" y1="${height - padB}" x2="${width - padR}" y2="${height - padB}" stroke="#e2e8f0" stroke-width="1"/>
                    ${pts.length > 1 ? `<polyline fill="none" stroke="${color}" stroke-width="2" points="${polyline}"/>` : ''}
                    ${dots}
                </svg>
            </div>
        `;
    }

    function getScoutRangeBadgeHTML(p) {
        if (!p) return '-';
        if (p.scoutPotMin != null && p.scoutPotMax != null) {
            const minG = U.valToGrade(p.scoutPotMin);
            const maxG = U.valToGrade(p.scoutPotMax);
            const text = minG === maxG ? minG : `${minG}~${maxG}`;
            const isElite = p.scoutTier === 'elite' || p.isLegend || (p.scoutPotMax - p.scoutPotMin <= 1);
            return `<span class="scout-range-badge ${isElite ? 'elite' : ''}" title="${isElite ? '시대의 재능 (정확도 높음)' : '스카우팅 추정 구간'}">${text}</span>`;
        }
        return getGradeBadgeHTML(p.potential);
    }

    root.BGM.Charts = {
        getGradeBadgeHTML,
        getScoutRangeBadgeHTML,
        getPlayerBadgesHTML,
        getExpCellHTML,
        getExpRoleLabel,
        getEffectiveRatingCellHTML,
        getWarStackedBarHTML,
        renderWARChartSVG,
        renderLineChartSVG
    };
})(window);
