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
        if (p.isLegend) tags.push(`<span class="tag-badge tag-legend">⭐레전드</span>`);
        if (p.isForeign) tags.push(`<span class="tag-badge tag-foreign">용병</span>`);
        if (p.isFA) tags.push(`<span class="tag-badge tag-fa">FA</span>`);
        if (p.hasMLBBadge) tags.push(`<span class="tag-badge tag-mlb">✈️MLB</span>`);
        if (p.isToxic) tags.push(`<span class="tag-badge tag-toxic">먹튀</span>`);
        const info = U.getExpInfo(p.exp);
        if (info.level >= 8) tags.push(`<span class="tag-badge tag-vet">노련Lv.${info.level}</span>`);
        return tags.join('');
    }

    function getExpCellHTML(p) {
        const info = U.getExpInfo(p.exp);
        const lvClass = `exp-lv-${info.tier}`;
        const bonusStr = info.bonus > 0 ? `+${info.bonus.toFixed(2)}` : '+0.00';
        const title = `${info.title} | 누적 EXP: ${info.exp}${info.nextExp ? ` / 다음 레벨 ${info.nextExp}` : ' (MAX)'} | 노련함 보정: ${bonusStr}`;
        return `
            <div class="exp-cell" title="${U.escHTML(title)}">
                <span class="exp-pill ${lvClass}">Lv.${info.level} ${U.escHTML(info.title)}</span>
                <div class="exp-bar-track"><div class="exp-bar-fill" style="width:${info.progressPct}%;"></div></div>
                <span class="exp-bonus-text">${bonusStr} 보정</span>
            </div>
        `;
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
            ? p.yearlyStats.slice(-14) // overflow fix: show most recent 14 seasons clearly
            : [{ year: S.currentYear, war: seasonWar, expWar: Number(p.warExpSeason) || 0 }];

        const maxVal = Math.max(3, ...yearly.map(y => Math.abs(Number(y.war) || 0)), Math.abs(seasonWar));
        const chartW = Math.max(320, yearly.length * 36 + 44);
        const chartH = 92;
        const zeroY = 64;
        const maxBarH = 44;
        const barW = Math.min(24, Math.max(14, Math.floor((chartW - 50) / Math.max(1, yearly.length)) - 8));

        const barsSVG = yearly.map((y, idx) => {
            const val = Number(y.war) || 0;
            const expW = Math.max(0, Math.min(Math.max(0, val), Number(y.expWar) || 0));
            const abW = val >= 0 ? Math.max(0, val - expW) : 0;
            const x = 36 + idx * (barW + 10);
            const yrLabel = String(y.year || S.currentYear).slice(-2);

            if (val >= 0) {
                const abH = Math.round((abW / maxVal) * maxBarH);
                const exH = Math.round((expW / maxVal) * maxBarH);
                const totH = Math.max(2, abH + exH);
                const abY = zeroY - abH;
                const exY = abY - exH;
                return `
                    <rect x="${x}" y="${abY}" width="${barW}" height="${Math.max(0, abH)}" rx="2" fill="#2563eb"/>
                    ${exH > 0 ? `<rect x="${x}" y="${exY}" width="${barW}" height="${exH}" rx="2" fill="#f59e0b"/>` : ''}
                    <text x="${x + barW / 2}" y="${Math.max(10, zeroY - totH - 3)}" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#1e3a8a">${val.toFixed(1)}</text>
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
            <div style="background:#fff; border:1px solid var(--border-color); border-radius:8px; padding:8px; overflow-x:auto;">
                <div class="war-legend" style="margin-bottom:4px;">
                    <span><i class="war-dot" style="background:#2563eb;"></i>능력치 WAR</span>
                    <span><i class="war-dot" style="background:#f59e0b;"></i>노련함 EXP WAR</span>
                    <span><i class="war-dot" style="background:#ef4444;"></i>마이너스</span>
                </div>
                <svg viewBox="0 0 ${chartW} ${chartH}" style="width:100%; min-width:300px; height:${chartH}px;">
                    <line x1="28" y1="${zeroY}" x2="${chartW - 8}" y2="${zeroY}" stroke="#cbd5e1" stroke-width="1"/>
                    <text x="4" y="24" font-size="8" fill="#94a3b8">+${maxVal.toFixed(0)}</text>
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

    root.BGM.Charts = {
        getGradeBadgeHTML,
        getPlayerBadgesHTML,
        getExpCellHTML,
        getEffectiveRatingCellHTML,
        getWarStackedBarHTML,
        renderWARChartSVG,
        renderLineChartSVG
    };
})(window);
