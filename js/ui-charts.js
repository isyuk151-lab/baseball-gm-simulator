/* KBO GM Simulator v1.0 - Badges, Bars & SVG Charts */
(function (root) {
    const C = root.BGM.C;
    const U = root.BGM.U;
    const S = root.BGM.State;

    function getGradeBadgeHTML(valOrStr) {
        const gStr = typeof valOrStr === 'number' ? U.valToGrade(valOrStr) : (valOrStr || '?');
        const bg = C.GRADE_COLORS[gStr] || '#64748b';
        return `<span class="grade-badge" style="background:${bg};">${U.escHTML(gStr)}</span>`;
    }

    function getPlayerBadgesHTML(p) {
        if (!p) return '';
        const tags = [];
        if (p.isLegend) tags.push(`<span title="스타/별선수" style="margin-left:3px; font-size:0.82rem;">⭐</span>`);
        if (p.ggWins > 0) tags.push(`<span class="tag-badge tag-legend" title="골든글러브 ${p.ggWins}회 수상">🧤${p.ggWins > 1 ? p.ggWins : ''}</span>`);
        if (p.isForeign) tags.push(`<span class="tag-badge tag-foreign">용병</span>`);
        if (p.isFA) tags.push(`<span class="tag-badge tag-fa">FA</span>`);
        if (p.isIndy) tags.push(`<span class="tag-badge tag-indy">🌿독립</span>`);
        if (p.hasMLBBadge) tags.push(`<span class="tag-badge tag-mlb">✈️MLB</span>`);
        if (p.isToxic) tags.push(`<span class="tag-badge tag-toxic">먹튀</span>`);
        return tags.join('');
    }

    function getExpCellHTML(p) {
        const info = U.getExpInfo(p.exp);
        const title = `${info.title} | 누적 EXP: ${info.exp}${info.nextExp ? ` / 다음 레벨 ${info.nextExp}` : ' (MAX)'}`;
        return `<span class="exp-pill exp-lv-${info.tier}" title="${U.escHTML(title)}">Lv.${info.level}</span>`;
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

        const maxVal = Math.max(3, ...yearly.map(y => Math.abs(Number(y.war) || 0)), Math.abs(seasonWar));
        const chartW = Math.max(320, yearly.length * 36 + 44);
        const chartH = 86;
        const zeroY = 58;
        const maxBarH = 42;
        const barW = Math.min(24, Math.max(14, Math.floor((chartW - 50) / Math.max(1, yearly.length)) - 8));

        const barsSVG = yearly.map((y, idx) => {
            const val = Number(y.war) || 0;
            const x = 36 + idx * (barW + 10);
            const yrLabel = String(y.year || S.currentYear).slice(-2);

            if (val >= 0) {
                const h = Math.max(2, Math.round((val / maxVal) * maxBarH));
                const yPos = zeroY - h;
                return `
                    <rect x="${x}" y="${yPos}" width="${barW}" height="${h}" rx="2" fill="#2563eb"/>
                    <text x="${x + barW / 2}" y="${Math.max(10, yPos - 3)}" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#1e3a8a">${val.toFixed(1)}</text>
                    <text x="${x + barW / 2}" y="${chartH - 6}" text-anchor="middle" font-size="8" fill="#64748b">${yrLabel}</text>
                `;
            } else {
                const negH = Math.max(3, Math.round((Math.abs(val) / maxVal) * 20));
                return `
                    <rect x="${x}" y="${zeroY}" width="${barW}" height="${negH}" rx="2" fill="#ef4444"/>
                    <text x="${x + barW / 2}" y="${zeroY + negH + 9}" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#dc2626">${val.toFixed(1)}</text>
                    <text x="${x + barW / 2}" y="${chartH - 6}" text-anchor="middle" font-size="8" fill="#64748b">${yrLabel}</text>
                `;
            }
        }).join('');

        return `
            <div style="background:var(--surface-card); border:1px solid var(--border-color); border-radius:8px; padding:8px; overflow-x:auto;">
                <svg viewBox="0 0 ${chartW} ${chartH}" style="width:100%; min-width:300px; height:${chartH}px;">
                    <line x1="28" y1="${zeroY}" x2="${chartW - 8}" y2="${zeroY}" stroke="#cbd5e1" stroke-width="1"/>
                    <text x="4" y="22" font-size="8" fill="#94a3b8">+${maxVal.toFixed(0)}</text>
                    <text x="14" y="${zeroY + 3}" font-size="8" fill="#94a3b8">0</text>
                    ${barsSVG}
                </svg>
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
        getEffectiveRatingCellHTML,
        getWarStackedBarHTML,
        renderWARChartSVG,
        renderLineChartSVG
    };
})(window);
