/* KBO GM Simulator v3.0 - Core Simulation Engine */
(function (root) {
    const C = root.BGM.C;
    const U = root.BGM.U;
    const S = root.BGM.State;
    const RULES = root.BGM.Rules;
    const FOREIGN_SLOT_LIMIT = root.BGM.Economy.RULES.FOREIGN.SLOTS;

    // ─── Helper Shortcuts ───────────────────────────────────────
    function logMsg(msg, broadcast = true) {
        if (root.BGM.UI && root.BGM.UI.appendLog) root.BGM.UI.appendLog(msg);
        if (broadcast && S.isHost && root.BGM.Net) {
            root.BGM.Net.broadcastPayload({ type: 'LOG_MSG', msg });
        }
    }

    function alertPip(text, broadcast = true) {
        if (root.BGM.UI && root.BGM.UI.setPipAlert) root.BGM.UI.setPipAlert(text);
        if (broadcast && S.isHost && root.BGM.Net) {
            root.BGM.Net.broadcastPayload({ type: 'ALERT_MSG', text });
        }
    }

    function recordPlayerMovement(fromTeam, toTeam, outgoing = [], incoming = []) {
        const notable = players => (players || []).filter(player => player && (Number(player.current) || 0) >= 8);
        const movedOut = notable(outgoing);
        const movedIn = notable(incoming);
        if (!movedOut.length && !movedIn.length) return false;
        const side = (team, players) => {
            const labels = players.map(player => `${player.name}(${U.valToGrade(player.current)})`);
            return `${team}${labels.length ? ` ${labels.join(', ')}` : ''}`;
        };
        const record = {
            id: U.uid('move'),
            year: S.currentYear,
            from: fromTeam || '이전 소속',
            to: toTeam || '새 소속',
            outgoing: movedOut.map(player => ({ id: player.id, name: player.name, grade: U.valToGrade(player.current) })),
            incoming: movedIn.map(player => ({ id: player.id, name: player.name, grade: U.valToGrade(player.current) })),
            text: `${side(fromTeam || '이전 소속', movedOut)} <> ${side(toTeam || '새 소속', movedIn)}`
        };
        if (!Array.isArray(S.playerMovementLog)) S.playerMovementLog = [];
        S.playerMovementLog.unshift(record);
        if (S.playerMovementLog.length > 120) S.playerMovementLog.length = 120;
        if (root.BGM.UI?.showPlayerMovement) root.BGM.UI.showPlayerMovement(record);
        logMsg(`🔁 <b>[주요 선수 이동]</b> ${record.text}`);
        return true;
    }

    function getMyRoster() {
        return S.allTeamRosters[S.myTeamName] || [];
    }

    function getMyTotalSalary() {
        return getMyRoster().reduce((s, p) => s + (Number(p.salary) || 0), 0);
    }

    function getTeamLegacyBonuses(teamName) {
        const isPlayerTeam = teamName === S.myTeamName;
        const hof = isPlayerTeam ? (S.teamHallOfFameMap[teamName] || { retiredNumbers: [], hallOfFame: [], mlbAlumni: [] }) : { retiredNumbers: [], hallOfFame: [], mlbAlumni: [] };
        const retiredCount = (hof.retiredNumbers || []).length;
        const hofCount = (hof.hallOfFame || []).length;
        const mlbIds = new Set();
        if (isPlayerTeam) (S.postedPlayersMap[teamName] || []).filter(p => !p.noPostingReward).forEach(p => mlbIds.add(p.id));
        (hof.mlbAlumni || []).forEach(p => mlbIds.add(p.id));
        const mlbCount = mlbIds.size;

        return {
            retiredCount,
            hofCount,
            mlbCount,
            capBonus: 0,
            expBonus: retiredCount * 3 + hofCount * 6 + mlbCount * 9,
            legendBonusChance: 0,
            starAwakeningChance: Math.min(0.35, retiredCount * 0.015 + hofCount * 0.005 + mlbCount * 0.02)
        };
    }

    function tryStarAwakening(p, teamName) {
        const legacy = getTeamLegacyBonuses(teamName);
        const potentialBonus = Math.min(0.03, Math.max(0, Number(p.potential) || 0) / 15 * 0.03);
        const chance = Math.min(0.35, 0.03 + legacy.starAwakeningChance + potentialBonus);
        if (p.isLegend || Math.random() >= chance) return false;
        p.isLegend = true;
        p.isStarAwakened = true;
        const awakeningBoost = 3;
        p.current = Math.min(15, p.current + awakeningBoost);
        p.potential = Math.min(15, p.potential + awakeningBoost);
        p.scoutPotMin = p.potential;
        p.scoutPotMax = p.potential;
        p.scoutTier = 'elite';
        p.peakCurrent = Math.max(p.peakCurrent || 0, p.current);
        p.lastChangeReason = '신인 스타 각성';
        logMsg(`🌟 <b>[신인 스타 각성]</b> ${teamName} ${p.name} 각성! (현재 ${U.valToGrade(p.current)} · 잠재 ${U.valToGrade(p.potential)})`);
        if (teamName === S.myTeamName && root.BGM.UI && root.BGM.UI.showStarAwakening) root.BGM.UI.showStarAwakening(p);
        return true;
    }

    function getEffectiveCap(teamName) {
        const info = C.TEAM_MARKET_SIZES[teamName] || { baseCap: 100 };
        const legacy = getTeamLegacyBonuses(teamName);
        const isHumanTeam = teamName === S.myTeamName || S.playersInRoom.some(player => player.teamName === teamName);
        const penalty = isHumanTeam ? (S.teamLastSeasonCapPenaltyMap[teamName] || 0) : 0;
        const tokenBonus = Number(S.tokenCapBonusMap[teamName]) || 0;
        const gmLevelBonus = teamName === S.myTeamName ? Math.max(0, (Number(S.gmLevel) || 1) - 1) : 0;
        const bonus = (teamName === S.myTeamName ? S.playoffCapBonus : 0) + legacy.capBonus + tokenBonus + gmLevelBonus;
        return Math.max(60, U.round1(info.baseCap + bonus - penalty));
    }

    function getTeamSalary(teamName) {
        return (S.allTeamRosters[teamName] || []).reduce((sum, p) => sum + (Number(p.salary) || 0), 0);
    }

    function getMaxTeamSalary(teamName) {
        const isHumanTeam = teamName === S.myTeamName || S.playersInRoom.some(player => player.teamName === teamName);
        return U.round1(getEffectiveCap(teamName) * (isHumanTeam ? 1.3 : 1.1));
    }

    function canAffordContract(teamName, oldSalary, newSalary) {
        return getTeamSalary(teamName) - (Number(oldSalary) || 0) + (Number(newSalary) || 0) <= getMaxTeamSalary(teamName);
    }

    function applyNextSeasonCapPenalties() {
        C.KBO_TEAMS.forEach(team => {
            const isHumanTeam = team === S.myTeamName || S.playersInRoom.some(player => player.teamName === team);
            if (!isHumanTeam) {
                S.teamLastSeasonCapPenaltyMap[team] = 0;
                return;
            }
            const excess = Math.max(0, getTeamSalary(team) - getEffectiveCap(team));
            S.teamLastSeasonCapPenaltyMap[team] = U.round1(excess * 0.5);
        });
    }

    function spendFaTokenForCap(teamName) {
        const tokens = S.faTokensMap[teamName] || 0;
        if (tokens < 1) return false;
        S.faTokensMap[teamName] = tokens - 1;
        S.tokenCapBonusMap[teamName] = U.round1((S.tokenCapBonusMap[teamName] || 0) + 0.5);
        logMsg(`🪙 <b>[FA 토큰 사용]</b> ${teamName} 토큰 1개 → 샐러리캡 <b>+0.5억</b> 증액 (누적 +${S.tokenCapBonusMap[teamName].toFixed(1)}억)`);
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
        return true;
    }

    function signMultiYearExtension(teamName, playerId, years) {
        const roster = S.allTeamRosters[teamName] || [];
        const p = roster.find(x => x.id === playerId);
        if (!p || p.isForeign || p.contractYears > 2 || p.age > 34) return false;
        const extYears = U.clamp(Number(years) || 3, 2, 4);
        const base = Math.max(1, estimateSalary(p.current, false));
        const newSal = Math.max(1, Math.round(base * (extYears === 2 ? 0.9 : 0.8)));
        p.salary = newSal;
        p.contractYears = extYears;
        p.lastChangeReason = `📝 비FA 다년계약 (${extYears}년 연${newSal}억)`;
        logMsg(`📝 <b>[비FA 다년계약]</b> ${teamName} <b>${p.name}</b> ${extYears}년 / 연 ${newSal}억 (프리미엄 포함)`);
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
        return true;
    }

    function signOffseasonExtension(teamName, playerId, years) {
        if (!S.isHost || S.phase !== 'OFFSEASON') return false;
        const p = (S.allTeamRosters[teamName] || []).find(x => x.id === playerId);
        const term = Number(years);
        if (!p || p.isForeign || p.age >= 40 || p.isFA || ![2, 4].includes(term)) return false;
        const base = Math.max(1, estimateSalary(p.current, false));
        const salary = Math.max(1, Math.round(base * (term === 2 ? 0.9 : 0.8)));
        if (!canAffordContract(teamName, p.salary, salary)) return false;
        p.salary = salary;
        p.contractYears = term;
        p.lastChangeReason = `비FA 오프시즌 연장 ${term}년`;
        logMsg(`📝 <b>[비FA 연장]</b> ${teamName} <b>${p.name}</b> ${term}년 / 연 ${salary}억`);
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
        return true;
    }

    function getNegotiationOptions(player, teamName) {
        const isHomegrown = isHomegrownForTeam(player, teamName);
        const isStar = !!(player.isLegend || player.isStarAwakened);
        const resignMultiplier = root.BGM.Economy.RULES.CONTRACT_BY_AGE.RESIGN_DEMAND_MULTIPLIER;
        const base = Math.max(0.5, estimateSalary(player.current, false) * resignMultiplier);
        // 화면에는 3개 협상안만 제공합니다: 노장 1·3·5년, 그 외 3·4·6년.
        const offeredYears = player.age >= 33 ? [1, 3, 5] : [3, 4, 6];
        const options = [];
        offeredYears.forEach(years => {
            const termOffset = player.age <= 24
                ? (years - 3) * 0.055
                : (player.age >= 33 ? -(years - 1) * 0.045 : (years - 3) * 0.015);
            const loyaltyDiscount = isHomegrown ? 0.95 : 1;
            const starDiscount = isStar ? 0.92 : 1;
            const annual = Math.max(0.5, Math.round(base * (1 + termOffset) * loyaltyDiscount * starDiscount * 2) / 2);
            options.push({ years, salary: annual, label: `${years}년 · 연 ${annual}억 (총 ${U.round1(years * annual)}억)` });
        });
        return options;
    }

    function getFaContractOptions(player) {
        const demand = Math.max(0.5, Number(player.salary) || estimateSalary(player.current, false));
        const years = player.isReleased && Number(player.contractYears) > 0
            ? [Number(player.contractYears), Number(player.contractYears), Number(player.contractYears)]
            : (player.age >= 33 ? [1, 2, 3] : [2, 3, 4]);
        const multipliers = player.isReleased && Number(player.contractYears) > 0
            ? [1.1, 1, 0.9]
            : (player.age >= 33 ? [1.15, 1, 0.9] : [1.15, 1, 0.92]);
        return years.map((term, idx) => {
            const salary = Math.max(0.5, Math.round(demand * multipliers[idx] * 2) / 2);
            const kind = idx === 0 ? '연봉 우선' : idx === 1 ? '균형형' : '절감형';
            return { years: term, salary, label: `${kind} · ${term}년 / 연 ${salary}억 (총 ${U.round1(term * salary)}억)` };
        });
    }

    function getPositionDepth(teamName, position) {
        const players = (S.allTeamRosters[teamName] || []).filter(p => p.position === position);
        const first = players.filter(p => p.tier === 1).map(p => p.name);
        const second = players.filter(p => p.tier !== 1).map(p => p.name);
        return { first, second };
    }

    function grantGMExp(amount, reason) {
        const pts = Math.max(0, Math.round(Number(amount) || 0));
        if (pts <= 0) return;
        S.gmExp += pts;
        let leveled = false;
        while (S.gmExp >= 100) {
            S.gmExp -= 100;
            S.gmLevel += 1;
            leveled = true;
        }
        if (reason) logMsg(`🏅 <b>[단장 EXP +${pts}]</b> ${reason}${leveled ? ` 🎉 <b>단장 Lv.${S.gmLevel} 승급!</b>` : ''}`);
    }

    // ─── Experience (EXP / 노련함) Engine ────────────────────────
    function syncPlayerExpDerived(p) {
        const info = U.getExpInfo(p.exp);
        p.exp = info.exp;
        p.expLevel = info.level;
        p.veteranBonus = info.bonus;
        p.effectiveCurrent = U.round2(U.clamp((Number(p.current) || 1) + info.bonus, 1, 16.5));
        return info;
    }

    function grantPlayerExp(p, rawAmount) {
        if (!p) return false;
        const oldLv = U.getExpInfo(p.exp).level;
        let mult = 1.0;
        if (p.isLegend) mult += 0.15;
        if (p.hasMLBBadge) mult += 0.20;
        const gained = Math.max(1, Math.round(rawAmount * mult));
        p.exp = (Number(p.exp) || 0) + gained;
        p.expSeason = (Number(p.expSeason) || 0) + gained;
        const info = syncPlayerExpDerived(p);
        return info.level > oldLv;
    }

    // ─── Player Creation & History ──────────────────────────────
    function estimateSalary(curr, isForeign, isInitialOrMarket = false) {
        if (root.BGM.Economy) return root.BGM.Economy.estimateSalary(curr, isForeign, isInitialOrMarket);
        let base = C.MARKET_SALARY_TABLE[Math.round(curr)] || 1;
        if (isForeign) return Math.min(isInitialOrMarket ? 7 : 10, Math.max(1, Math.round(base * 0.65)));
        return curr <= 4 ? 1 : Math.max(1, Math.round(base));
    }

    function estimateSalaryAtRating(rating) {
        if (root.BGM.Economy?.estimateSalaryAtRating) return root.BGM.Economy.estimateSalaryAtRating(rating);
        return estimateSalary(rating, false);
    }

    function applyFADemandPremium(player) {
        if (!player || player.faDemandAdjusted) return;
        const faRules = root.BGM.Economy?.RULES?.FA_MARKET || {};
        const completedSevenYearRookieDeal = player.isRookieContract && (Number(player.rookieSeasonsCompleted) || 0) >= 6;
        const premium = completedSevenYearRookieDeal
            ? Number(faRules.SEVEN_YEAR_ROOKIE_DEMAND_PREMIUM) || 1.30
            : Number(faRules.DEMAND_PREMIUM) || 1.35;
        const marketBase = estimateSalary(player.current, false) * premium;
        const currentDemand = (Number(player.salary) || 1) * 1.15;
        player.salary = Math.max(0.5, Math.round(Math.max(marketBase, currentDemand) * 2) / 2);
        player.faDemandAdjusted = true;
    }

    function isFAEligible(player, year = S.currentYear) {
        const current = Number(player?.current) || 0;
        if (current < 5) return false; // C- 미만은 FA 시장 진입 불가
        const currentEligible = current >= (Number(year) <= 2029 ? 5 : 6);
        const veteranEligible = U.getExpInfo(player?.exp).level >= 5; // 주전급 노련함 이상은 C-도 시장 진입 가능
        return currentEligible || veteranEligible;
    }

    function normalizeFAMarketPool() {
        if (!S.marketPool || !Array.isArray(S.marketPool.fa)) return;
        const unavailableIds = new Set([
            ...C.KBO_TEAMS.flatMap(team => S.allTeamRosters[team] || []),
            ...Object.values(S.postedPlayersMap || {}).flat()
        ].map(player => player?.id).filter(Boolean));
        const seenIds = new Set();
        S.marketPool.fa = S.marketPool.fa.filter(player => {
            if (!player?.id || unavailableIds.has(player.id) || seenIds.has(player.id) || !isFAEligible(player)) return false;
            seenIds.add(player.id);
            return true;
        });
    }

    function addFAToMarket(player) {
        if (!player || !isFAEligible(player)) return false;
        if (!Array.isArray(S.marketPool.fa)) S.marketPool.fa = [];
        normalizeFAMarketPool();
        if (S.marketPool.fa.some(item => item.id === player.id)) return false;
        S.marketPool.fa.push(player);
        return true;
    }

    function createPlayer(pos, age, currVal, potVal, isForeign = false, isFA = false, isLegend = false, legendName = '', initialTeam = '') {
        let curr = typeof currVal === 'number' ? currVal : U.gradeToVal(currVal || 'C');
        let pot = typeof potVal === 'number' ? potVal : U.gradeToVal(potVal || 'B');

        if (isLegend) {
            pot = typeof potVal === 'number' ? potVal : U.randInt(12, 15);
            curr = typeof currVal === 'number' ? currVal : U.randInt(8, 9);
            if (curr > pot) curr = pot;
        } else {
            pot = typeof potVal === 'number' ? potVal : Math.min(13, Math.max(curr, U.randInt(6, 9)));
            if (pot < curr) pot = curr;
        }

        const pAge = age || (isLegend ? 22 : U.randInt(20, 31));
        if (!legendName && pAge <= 23 && !isForeign && !isLegend) {
            curr = U.clamp(curr, 2, 4);
        }

        const name = legendName || (isForeign ? U.getRandomForeignName() : U.getRandomKoreanName());
        const sal = estimateSalary(curr, isForeign);
        const cYears = isForeign ? 1 : U.randInt(2, 4);

        // Realistic starting EXP based on age, foreign experience, and legend pedigree
        let initialExp = 0;
        if (isForeign) {
            initialExp = U.randInt(220, 560); // 해외 리그 경험 반영 (Lv.3~6)
        } else if (pAge <= 20) {
            initialExp = U.randInt(0, 25);    // 루키 (Lv.1)
        } else {
            const expYears = pAge - 20;
            initialExp = Math.round(expYears * U.randInt(42, 68) + (isLegend ? 85 : 0));
        }

        const p = {
            id: U.uid('p'),
            name,
            position: pos || U.pickRandom(C.POSITIONS),
            age: pAge,
            lastAgeUpdateYear: S.currentYear,
            current: curr,
            potential: pot,
            form: 0,
            peakCurrent: curr,
            startCurrent: curr,
            seasonStartCurrent: curr,
            debutYear: S.currentYear,
            exp: initialExp,
            expSeason: 0,
            expLevel: 1,
            veteranBonus: 0,
            effectiveCurrent: curr,
            warSeason: 0,
            warCareer: 0,
            warSeasonRaw: 0,
            warCareerRaw: 0,
            lastSalaryArbitrationWar: 0,
            warExpSeason: 0,
            warExpCareer: 0,
            warExpSeasonRaw: 0,
            warExpCareerRaw: 0,
            salary: sal,
            contractYears: cYears,
            rookieContractLength: 0,
            tier: 2,
            isLegend: !!isLegend,
            isForeign: !!isForeign,
            isFA: !!isFA,
            faType: isFA ? 'externalFA' : 'annual',
            isInternalFA: false,
            isToxic: false,
            lockState: 0,
            isLockedToTier2: false,
            isUntradeable: false,
            teamTenure: 1,
            hasMLBBadge: false,
            postedMLBYears: 0,
            mlbClub: '',
            mlbAbroadYears: 0,
            mlbStartCurrent: curr,
            overseasHistory: [],
            originTeam: initialTeam || '',
            lastChangeReason: '🔄 신규 계약',
            growthHistory: [],
            yearlyStats: [],
            teamWarMap: initialTeam ? { [initialTeam]: 0 } : {},
            teamWarRawMap: initialTeam ? { [initialTeam]: 0 } : {},
            teamHistory: initialTeam ? [{ startYear: S.currentYear, endYear: S.currentYear, startQuarter: 1, endQuarter: 1, team: initialTeam }] : [],
            championships: []
        };
        syncPlayerExpDerived(p);
        return p;
    }

    function getRosterQuarter() {
        if (S.phase === 'TRADE_1') return 2;
        if (S.phase === 'TRADE_2') return 3;
        if (S.phase === 'TRADE_3' || S.phase === 'PS_READY' || S.phase === 'PS_IN_PROGRESS' || S.phase === 'OFFSEASON_READY') return 4;
        return 1;
    }

    function recordTeamChange(player, newTeamName, year) {
        if (!player || !newTeamName) return;
        const quarter = getRosterQuarter();
        if (!Array.isArray(player.teamHistory)) player.teamHistory = [];
        const last = player.teamHistory[player.teamHistory.length - 1];
        if (last && last.team === newTeamName) {
            last.endYear = year;
            last.endQuarter = quarter;
        } else {
            if (last) {
                last.endYear = year;
                last.endQuarter = Math.max(Number(last.startQuarter) || 1, quarter - 1);
            }
            player.teamHistory.push({ startYear: year, endYear: year, startQuarter: quarter, endQuarter: quarter, team: newTeamName });
            player.teamTenure = 1;
            player.homegrownTeamName = '';
        }
    }

    function recordOverseasStint(player, club, year = S.currentYear) {
        if (!player || !club) return;
        if (!Array.isArray(player.overseasHistory)) player.overseasHistory = [];
        let active = player.overseasHistory.find(stint => stint.active);
        if (!active) {
            active = { club, startYear: Number(year) || S.currentYear, endYear: Number(year) || S.currentYear, active: true };
            player.overseasHistory.push(active);
        } else {
            active.club = club;
            active.endYear = Number(year) || S.currentYear;
        }
        player.mlbStartCurrent = Number.isFinite(Number(player.mlbStartCurrent)) ? Number(player.mlbStartCurrent) : Number(player.current) || 1;
    }

    function closeOverseasStint(player, year = S.currentYear) {
        const active = (player?.overseasHistory || []).find(stint => stint.active);
        if (active) { active.endYear = Number(year) || S.currentYear; active.active = false; }
    }

    function isHomegrownForTeam(player, teamName) {
        if (!player || !teamName) return false;
        if (player.homegrownTeamName) return player.homegrownTeamName === teamName;
        const lastTeam = player.teamHistory?.[player.teamHistory.length - 1]?.team;
        return (Number(player.teamTenure) || 1) >= RULES.HOMEGROWN.minimumTeamTenure && (!lastTeam || lastTeam === teamName);
    }

    function syncRosterTeamHistory(teamName) {
        (S.allTeamRosters[teamName] || []).forEach(p => {
            if (!Array.isArray(p.teamHistory) || p.teamHistory.length === 0) {
                p.teamHistory = [{ startYear: S.currentYear, endYear: S.currentYear, team: teamName }];
            } else {
                const last = p.teamHistory[p.teamHistory.length - 1];
                if (last.team === teamName) last.endYear = S.currentYear;
            }
        });
    }

    // ─── Lineup Slot Assignment (Uses Effective Rating!) ────────
    function compareForLineup(a, b) {
        const managerForm = player => {
            const form = Number(player?.form) || 0;
            return Math.sign(form) * Math.floor(Math.abs(form) + 0.5);
        };
        const effA = U.getEffectiveRating(a) + managerForm(a);
        const effB = U.getEffectiveRating(b) + managerForm(b);
        return (effB - effA) || (b.current - a.current) || (b.potential - a.potential);
    }

    function assignLineupSlotsForRoster(roster) {
        const tier1 = (roster || []).filter(p => p.tier === 1);
        const assignedIds = new Set();
        const slotMap = {};

        const spList = tier1.filter(p => p.position === '선발').sort(compareForLineup);
        const rpList = tier1.filter(p => p.position === '불펜').sort(compareForLineup);
        const cList  = tier1.filter(p => p.position === '포수').sort(compareForLineup);
        const ifList = tier1.filter(p => p.position === '내야수').sort(compareForLineup);
        const ofList = tier1.filter(p => p.position === '외야수').sort(compareForLineup);

        const place = (slotId, p) => {
            slotMap[slotId] = p || null;
            if (p) assignedIds.add(p.id);
        };

        // 1. 선발 (5주전 + 1후보)
        ['SP1', 'SP2', 'SP3', 'SP4', 'SP5', 'SP_BACKUP'].forEach((id, i) => place(id, spList[i]));

        // 2. 불펜 (1마무리 + 4불펜)
        place('CL', rpList[0]);
        ['RP1', 'RP2', 'RP3', 'RP4'].forEach((id, i) => place(id, rpList[i + 1]));

        // 3. 롱릴리프
        const lrCandidates = [...spList.slice(6), ...rpList.slice(5)]
            .filter(p => !assignedIds.has(p.id))
            .sort(compareForLineup);
        place('LR', lrCandidates[0]);

        // 4. 포수 (1주전 + 1후보)
        place('C_MAIN', cList[0]);
        place('C_BACKUP', cList[1]);

        // 5. 내야 (4주전 + 1후보)
        ['IF1', 'IF2', 'IF3', 'IF4'].forEach((id, i) => place(id, ifList[i]));
        place('IF_BACKUP', ifList[4]);

        // 6. 외야 (3주전 + 1후보)
        ['OF1', 'OF2', 'OF3'].forEach((id, i) => place(id, ofList[i]));
        place('OF_BACKUP', ofList[3]);

        // 7. 지명타자 (주전 야수 제외 최고 실효기량 타자)
        const mainHitters = new Set([
            cList[0]?.id,
            ifList[0]?.id, ifList[1]?.id, ifList[2]?.id, ifList[3]?.id,
            ofList[0]?.id, ofList[1]?.id, ofList[2]?.id
        ].filter(Boolean));
        const dhCandidates = tier1
            .filter(p => (p.position === '포수' || p.position === '내야수' || p.position === '외야수') && !mainHitters.has(p.id))
            .sort(compareForLineup);
        const dhPlayer = dhCandidates[0] || null;
        if (dhPlayer) {
            if (slotMap.C_BACKUP && slotMap.C_BACKUP.id === dhPlayer.id) {
                slotMap.C_BACKUP = cList.find(p => p.id !== dhPlayer.id && !assignedIds.has(p.id)) || null;
                if (slotMap.C_BACKUP) assignedIds.add(slotMap.C_BACKUP.id);
            }
            if (slotMap.IF_BACKUP && slotMap.IF_BACKUP.id === dhPlayer.id) {
                slotMap.IF_BACKUP = ifList.find(p => p.id !== dhPlayer.id && !assignedIds.has(p.id)) || null;
                if (slotMap.IF_BACKUP) assignedIds.add(slotMap.IF_BACKUP.id);
            }
            if (slotMap.OF_BACKUP && slotMap.OF_BACKUP.id === dhPlayer.id) {
                slotMap.OF_BACKUP = ofList.find(p => p.id !== dhPlayer.id && !assignedIds.has(p.id)) || null;
                if (slotMap.OF_BACKUP) assignedIds.add(slotMap.OF_BACKUP.id);
            }
            place('DH', dhPlayer);
        } else {
            slotMap.DH = null;
        }

        // 8. 예비 선수 (남은 1군)
        const reserveByPos = { '선발': [], '불펜': [], '포수': [], '내야수': [], '외야수': [] };
        tier1.filter(p => !assignedIds.has(p.id)).sort(compareForLineup).forEach(p => {
            const k = reserveByPos[p.position] ? p.position : '내야수';
            const n = reserveByPos[k].length + 1;
            reserveByPos[k].push({
                id: `RES_${k}_${n}`, group: k, role: '예비',
                name: `${k}예비${n > 1 ? ' ' + n : ''}`, pos: k, weight: 0.05, player: p
            });
        });

        const defMap = {};
        C.ENTRY_SLOT_DEFS.forEach(d => { defMap[d.id] = d; });

        const result = [];
        const pushGroup = (ids, posKey) => {
            ids.forEach(id => { if (defMap[id]) result.push({ ...defMap[id], player: slotMap[id] || null }); });
            if (reserveByPos[posKey]) result.push(...reserveByPos[posKey]);
        };

        pushGroup(['SP1', 'SP2', 'SP3', 'SP4', 'SP5', 'SP_BACKUP'], '선발');
        pushGroup(['CL', 'RP1', 'RP2', 'RP3', 'RP4', 'LR'], '불펜');
        pushGroup(['C_MAIN', 'C_BACKUP'], '포수');
        pushGroup(['IF1', 'IF2', 'IF3', 'IF4', 'DH', 'IF_BACKUP'], '내야수');
        pushGroup(['OF1', 'OF2', 'OF3', 'OF_BACKUP'], '외야수');

        return result;
    }

    // ─── Team Power Breakdown (Ability + Veteran EXP Bonus!) ─────
    function calculateTeamPowerBreakdown(roster) {
        const slots = assignLineupSlotsForRoster(roster);
        const groups = ['선발', '불펜', '포수', '내야수', '외야수'];
        const effSum = { '선발': 0, '불펜': 0, '포수': 0, '내야수': 0, '외야수': 0 };
        const rawSum = { '선발': 0, '불펜': 0, '포수': 0, '내야수': 0, '외야수': 0 };
        const gameSum = { '선발': 0, '불펜': 0, '포수': 0, '내야수': 0, '외야수': 0 };
        const wTot   = { '선발': 0, '불펜': 0, '포수': 0, '내야수': 0, '외야수': 0 };

        let expLvSum = 0;
        let expLvCount = 0;

        slots.forEach(slot => {
            const g = slot.group === '지명타자' ? '내야수' : slot.group;
            const rawVal = slot.player ? Number(slot.player.current) || 1 : 1.0;
            const effVal = slot.player ? U.getEffectiveRating(slot.player) : 1.0;
            effSum[g] += effVal * slot.weight;
            gameSum[g] += (effVal + (slot.player ? Number(slot.player.form) || 0 : 0)) * slot.weight;
            rawSum[g] += rawVal * slot.weight;
            wTot[g] += slot.weight;
            if (slot.player) {
                expLvSum += U.getExpInfo(slot.player.exp).level;
                expLvCount += 1;
            }
        });

        const posPowerRaw = {};
        const posPowerEff = {};
        const posGamePower = {};
        let rawOverall = 0;
        let overall = 0;
        let gameOverall = 0;

        groups.forEach(g => {
            const r = wTot[g] > 0 ? rawSum[g] / wTot[g] : 1.0;
            const e = wTot[g] > 0 ? effSum[g] / wTot[g] : 1.0;
            const game = wTot[g] > 0 ? gameSum[g] / wTot[g] : 1.0;
            posPowerRaw[g] = r;
            posPowerEff[g] = e;
            posGamePower[g] = game;
            const w = C.POS_WEIGHTS[g] || 0;
            rawOverall += r * w;
            overall += e * w;
            gameOverall += game * w;
        });

        return {
            overallNum: U.round2(overall),
            gamePowerNum: U.round2(gameOverall),
            posGamePower,
            rawOverallNum: U.round2(rawOverall),
            expBonusOverall: U.round2(Math.max(0, overall - rawOverall)),
            avgExpLevel: expLvCount > 0 ? U.round1(expLvSum / expLvCount) : 1.0,
            overallGrade: U.valToGrade(overall),
            starterGrade: U.valToGrade(posPowerEff['선발']),
            relieverGrade: U.valToGrade(posPowerEff['불펜']),
            catcherGrade: U.valToGrade(posPowerEff['포수']),
            infieldGrade: U.valToGrade(posPowerEff['내야수']),
            outfieldGrade: U.valToGrade(posPowerEff['외야수']),
            posPowerRaw,
            posPowerEff
        };
    }

    // ─── Auto-Assign 1군 (28명) ─────────────────────────────────
    function autoAssignFirstTierForTeam(teamName) {
        const roster = S.allTeamRosters[teamName];
        if (!Array.isArray(roster)) return;
        roster.forEach(p => { p.tier = 2; });

        const selected = new Set();
        const trySelect = p => {
            if (!p || selected.has(p.id) || p.isLockedToTier2) return false;
            if (selected.size >= 28) return false;
            p.tier = 1;
            selected.add(p.id);
            return true;
        };

        const byPos = pos => roster.filter(p => p.position === pos && !p.isLockedToTier2).sort(compareForLineup);
        const pickNeed = (pos, need) => {
            const list = byPos(pos);
            let cnt = 0;
            for (const p of list) {
                if (cnt >= need) break;
                if (trySelect(p)) cnt++;
            }
        };

        // Minimum balanced core
        pickNeed('선발', 5);
        pickNeed('불펜', 5);
        pickNeed('포수', 2);
        pickNeed('내야수', 5);
        pickNeed('외야수', 4);

        // Fill remaining up to 28 with best effective rating
        roster.filter(p => !selected.has(p.id) && !p.isLockedToTier2)
            .sort(compareForLineup)
            .forEach(p => trySelect(p));

        // If fewer than 28 because of locks, still allow locked? No, respect locks unless <18.
        if (selected.size < 18) {
            roster.filter(p => !selected.has(p.id)).sort(compareForLineup).forEach(p => {
                if (selected.size < 18) {
                    p.tier = 1;
                    selected.add(p.id);
                }
            });
        }
    }

    // ─── Initial World Generation ───────────────────────────────
    function resetStandings() {
        S.standings = C.KBO_TEAMS.map(name => {
            const hp = S.playersInRoom.find(p => p.teamName === name);
            const roster = S.allTeamRosters[name] || [];
            const pw = calculateTeamPowerBreakdown(roster);
            return {
                name,
                gmInfo: hp ? `👤 ${hp.name}` : '컴퓨터 AI',
                powerNum: pw.overallNum,
                rawPowerNum: pw.rawOverallNum,
                expBonus: pw.expBonusOverall,
                avgExpLv: pw.avgExpLevel,
                wins: 0,
                losses: 0,
                draws: 0,
                rate: '0.000'
            };
        });
    }

    function generateInitialRoster(teamName) {
        const realData = root.BGM.REAL_KBO_ROSTERS && root.BGM.REAL_KBO_ROSTERS[teamName];
        if (Array.isArray(realData) && realData.length > 0) {
            // Calibrate initial ratings to the 2026 regular-season finish.
            // Apply a gradual team adjustment so the initial power table has a modest spread.
            const seasonRatingOffset = {
                'kt 위즈': 0, '삼성 라이온즈': 0,
                'KIA 타이거즈': -0.5, 'LG 트윈스': -0.75,
                '두산 베어스': -1, 'SSG 랜더스': -1.5,
                '롯데 자이언츠': -1.75, 'NC 다이노스': -2,
                '한화 이글스': -2.25, '키움 히어로즈': -3.5
            }[teamName] ?? -1;
            const initialPlayers = realData.slice(0, 38).map(([name, pos, birthYear, curr, pot, isForeign, isLegend]) => {
                const age = Math.max(19, Math.min(44, S.currentYear - birthYear));
                // Anti-inflation scaling: 김도영 is fixed at A+/S (13/14); others scaled down slightly
                let adjCurr = curr;
                let adjPot = pot;
                if (name === '김도영') {
                    adjCurr = 13; // A+
                    adjPot = 14;  // S
                } else if (isForeign) {
                    // A- (11) = 특급 용병급, 연봉 상한 10억
                    adjCurr = Math.min(11, Math.max(7, curr - (curr >= 10 ? 1 : 0)));
                    adjPot = Math.min(11, Math.max(adjCurr, pot - (pot >= 10 ? 1 : 0)));
                } else {
                    if (adjCurr >= 8) adjCurr -= 1;
                    if (adjPot >= 11) adjPot -= 1;
                    adjCurr = Math.min(12, Math.max(2, adjCurr));
                    adjPot = Math.min(13, Math.max(adjCurr, adjPot));
                }
                adjCurr = U.clamp(adjCurr + seasonRatingOffset, 1, 15);
                adjPot = U.clamp(Math.max(adjCurr, adjPot + seasonRatingOffset), adjCurr, 15);
                const featuredStars = {
                    '전민재': [1, 1], '곽빈': [1, 1], '최민석': [1, 1], '구자욱': [1, 1],
                    '김도영': [1, 1], '황성빈': [1, 1], '최원준': [1, 1], '강백호': [1, 1],
                    '원태인': [1, 1], '노시환': [1, 1], '박영현': [1, 1], '양현종': [1, 1], '최정': [1, 1],
                    '레이예스': [1, 1], '페라자': [1, 1], '데이비슨': [1, 1]
                }[name];
                if (featuredStars) {
                    adjCurr = Math.min(15, adjCurr + featuredStars[0]);
                    adjPot = Math.max(adjCurr, Math.min(15, adjPot + featuredStars[1]));
                }
                const p = createPlayer(pos, age, adjCurr, adjPot, !!isForeign, false, !!isLegend, name, teamName);
                const contract = root.BGM.Economy
                    ? root.BGM.Economy.getInitialContract(name, age, adjCurr, !!isForeign, teamName)
                    : { years: isForeign ? 1 : 2, salary: estimateSalary(adjCurr, !!isForeign, true), isFA: false };
                p.salary = contract.salary;
                if (featuredStars) p.salary = Math.max(1, Math.round((p.salary * 1.15) / 0.5) * 0.5);
                p.contractYears = contract.years;
                p.isRookieContract = !!contract.isRookie;
                p.rookieContractLength = contract.isRookie ? Number(contract.years) || 0 : 0;
                p.rookieSeasonsCompleted = 0;
                p.isFA = !!contract.isFA;
                p.faType = contract.faType || 'annual';
                p.isInternalFA = p.faType === 'internalFA';
                if (isForeign) p.retentionTeam = teamName;
                return p;
            });
            // Keep realistic salary hierarchy while fitting the club's budget.
            const cap = (C.TEAM_MARKET_SIZES[teamName] || { baseCap: 100 }).baseCap;
            const payrollUseByTeam = {
                'LG 트윈스': 1.10, '삼성 라이온즈': 1.08, 'kt 위즈': 1.06,
                'KIA 타이거즈': 1.04, '두산 베어스': 1.02, 'SSG 랜더스': 1.00,
                '롯데 자이언츠': 0.98, 'NC 다이노스': 0.96, '한화 이글스': 0.94,
                '키움 히어로즈': 0.90
            };
            const targetPayroll = cap * (payrollUseByTeam[teamName] || 1.00);
            const payroll = initialPlayers.reduce((sum, p) => sum + (Number(p.salary) || 1), 0);
            if (payroll > targetPayroll) {
                const minimums = initialPlayers.length;
                const scalable = payroll - minimums;
                const scale = scalable > 0 ? Math.max(0, targetPayroll - minimums) / scalable : 1;
                initialPlayers.forEach(p => { p.salary = Math.max(1, Math.round((1 + Math.max(0, p.salary - 1) * scale) / 0.5) * 0.5); });
            }
            return initialPlayers;
        }
        // Fallback if real roster missing
        const roster = [];
        const plan = [
            { pos: '선발', count: 6 },
            { pos: '불펜', count: 7 },
            { pos: '포수', count: 3 },
            { pos: '내야수', count: 7 },
            { pos: '외야수', count: 6 }
        ];
        const sizeInfo = C.TEAM_MARKET_SIZES[teamName] || { minPw: 5.4, maxPw: 6.8 };
        const baseMid = (sizeInfo.minPw + sizeInfo.maxPw) / 2;
        plan.forEach(({ pos, count }) => {
            for (let i = 0; i < count; i++) {
                const age = i < 2 ? U.randInt(25, 32) : (i === count - 1 ? U.randInt(19, 23) : U.randInt(22, 30));
                const curr = U.clamp(Math.round(baseMid + (Math.random() * 4.4 - 2.0)), 2, 11);
                const pot = U.clamp(curr + U.randInt(0, age <= 24 ? 5 : 2), curr, 13);
                roster.push(createPlayer(pos, age, curr, pot, false, false, false, '', teamName));
            }
        });
        return roster;
    }

    function attachScoutingRange(p) {
        if (!p) return p;
        const pot = U.clamp(Number(p.potential) || 6, 1, 15);
        // Generational talents (legend or S/S+ potential) get a narrower scouting uncertainty band!
        let minSpread, maxSpread;
        if (p.isLegend || pot >= 13) {
            minSpread = U.randInt(0, 1);
            maxSpread = U.randInt(0, 1);
        } else if (pot >= 11) {
            minSpread = U.randInt(1, 2);
            maxSpread = U.randInt(0, 1);
        } else {
            minSpread = U.randInt(1, 3);
            maxSpread = U.randInt(1, 3);
        }
        p.scoutPotMin = U.clamp(pot - minSpread, Math.max(1, p.current), 15);
        p.scoutPotMax = U.clamp(pot + maxSpread, p.scoutPotMin, 15);
        p.scoutTier = (p.isLegend || pot >= 13) ? 'elite' : 'normal';
        return p;
    }

    function revealDraftedPotential(p) {
        if (!p) return;
        p.scoutPotMin = p.potential;
        p.scoutPotMax = p.potential;
        p.scoutTier = 'elite';
    }

    function buildFaTurnQueue() {
        normalizeFAMarketPool();
        S.faMarketRound = 1;
        S.faTurnQueue = buildBalancedFaTurnQueue(1);
        S.marketTurnIdx.fa = 0;
        S.marketPassedMap.fa = {};
    }

    function buildBalancedFaTurnQueue(round) {
        const humans = new Set((S.playersInRoom || []).map(player => player.teamName).filter(team => C.KBO_TEAMS.includes(team)));
        if (S.isSingleMode || humans.size === 0) humans.add(S.myTeamName);
        else humans.add(S.myTeamName);
        const humanTeams = [...humans].sort(() => Math.random() - 0.5);
        const aiTeams = C.KBO_TEAMS.filter(team => !humans.has(team)).sort(() => Math.random() - 0.5);
        const queue = Array(C.KBO_TEAMS.length).fill(null);

        if (humanTeams.length === 1) {
            const span = Math.min(3, queue.length);
            const start = round === 1 ? 0 : queue.length - span;
            const slot = start + U.randInt(0, span - 1);
            queue[slot] = humanTeams[0];
        } else {
            humanTeams.forEach((team, i) => {
                const ideal = humanTeams.length === 1 ? 0 : Math.round(i * (queue.length - 1) / (humanTeams.length - 1));
                let slot = ideal;
                while (queue[slot] && slot < queue.length - 1) slot++;
                while (queue[slot] && slot > 0) slot--;
                queue[slot] = team;
            });
        }
        let aiIdx = 0;
        return queue.map(team => team || aiTeams[aiIdx++]);
    }

    function startSecondFaMarketRound() {
        if ((Number(S.faMarketRound) || 0) >= 2) return false;
        S.faMarketRound = 2;
        S.faTurnQueue = buildBalancedFaTurnQueue(2);
        S.marketTurnIdx.fa = 0;
        S.marketPassedMap.fa = {};
        (S.marketPool.fa || []).forEach(p => {
            p.salary = Math.max(0.5, Math.round((Number(p.salary) || 1) * 0.8 * 2) / 2);
        });
        return true;
    }

    function buildForeignTurnQueue() {
        const humans = marketHumanOrder();
        const tickets = [];
        humans.forEach(t => { tickets.push(t, t); }); // 2 tickets per human player
        for (let i = tickets.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const tmp = tickets[i];
            tickets[i] = tickets[j];
            tickets[j] = tmp;
        }
        S.foreignTurnQueue = tickets;
    }

    function generateMarketPool() {
        // Keep unsigned foreign players for at most two seasons; replace expired market players.
        const foreign = (S.marketPool && Array.isArray(S.marketPool.foreign))
            ? S.marketPool.foreign.filter(p => p && (Number(p.foreignMarketYears) || 0) < 2)
            : [];
        while (foreign.length < 10) {
            const pos = foreign.length % 3 === 0 ? '외야수' : (foreign.length % 4 === 0 ? '내야수' : (foreign.length % 5 === 0 ? '불펜' : '선발'));
            // A- (11) is rare elite foreign ace!
            const roll = Math.random();
            const curr = roll < 0.10 ? 11 : (roll < 0.40 ? 10 : (roll < 0.80 ? 9 : 8));
            const pot = Math.min(11, curr + (curr < 11 && Math.random() < 0.25 ? 1 : 0));
            const prospect = createPlayer(pos, U.randInt(25, 31), curr, pot, true, false, false, '');
            prospect.foreignMarketYears = 0;
            foreign.push(prospect);
        }

        // Keep real FAs from contract expirations; avoid generic filler FAs.
        const fa = [];
        const existingIds = new Set();
        const existingFA = (S.marketPool && Array.isArray(S.marketPool.fa)) ? S.marketPool.fa : [];
        existingFA.forEach(p => {
            const player = U.ensurePlayerFields(p);
            if (isFAEligible(player) && !existingIds.has(player.id)) {
                existingIds.add(player.id);
                fa.push(player);
            }
        });

        // Very rare special origin spawns: 독립야구 출신 or 해외 리턴
        if (Math.random() < 0.25) {
            const pos = U.pickRandom(C.POSITIONS);
            const p = createPlayer(pos, U.randInt(24, 28), U.randInt(5, 7), U.randInt(7, 9), false, true, false, '');
            p.isIndy = true;
            p.faMarketYears = 1;
            p.marketEnteredYear = S.currentYear;
            p.salary = Math.max(1, Math.min(3, p.salary));
            p.lastChangeReason = '🌿 독립야구 출신 FA';
            fa.push(p);
        }
        if (Math.random() < 0.16) {
            const pos = U.pickRandom(C.POSITIONS);
            const p = createPlayer(pos, U.randInt(29, 34), U.randInt(8, 10), U.randInt(9, 11), false, true, false, '');
            p.hasMLBBadge = true;
            p.isMLBReturn = true;
            p.mlbClub = U.pickRandom(C.MLB_CLUBS);
            p.postedMLBYears = U.randInt(1, 4);
            p.mlbAbroadYears = U.randInt(1, 4); p.mlbStartCurrent = p.current;
            recordOverseasStint(p, p.mlbClub, S.currentYear - p.mlbAbroadYears + 1);
            const activeStint = p.overseasHistory.find(stint => stint.active);
            if (activeStint) activeStint.endYear = S.currentYear;
            p.faMarketYears = 1;
            p.marketEnteredYear = S.currentYear;
            grantPlayerExp(p, 200);
            p.lastChangeReason = '✈️ 해외리그 리턴 FA';
            fa.push(p);
        }

        S.marketPool = {
            foreign: foreign.slice(0, 14),
            fa: fa.filter(p => isFAEligible(p))
        };
        normalizeFAMarketPool();
        S.marketPool.fa.forEach(applyFADemandPremium);
        if ((Number(S.faMarketRound) || 0) <= 0) buildFaTurnQueue();
        buildForeignTurnQueue();
        runAIFaMarketTurns();
    }

    function getAIForeignPlayerRating(player) {
        if (!player) return 0;
        const current = Number(player.current) || 1;
        const effective = U.getEffectiveRating(player);
        const potentialBonus = Math.min(1, Math.max(0, (Number(player.potential) || current) - current) * 0.1);
        const agePenalty = Math.max(0, (Number(player.age) || 25) - 32) * 0.15;
        return current * 0.55 + effective * 0.45 + potentialBonus - agePenalty;
    }

    function releaseAIPlayerForRoster(teamName, player) {
        const roster = S.allTeamRosters[teamName] || [];
        const index = roster.findIndex(p => p.id === player.id);
        if (index < 0) return false;
        roster.splice(index, 1);
        player.isFA = isFAEligible(player);
        player.faMarketYears = 1;
        player.marketEnteredYear = S.phase === 'OFFSEASON' ? S.currentYear + 1 : S.currentYear;
        player.isReleased = true;
        player.faDemandAdjusted = true;
        player.salary = Math.max(1, Math.round((Number(player.salary) || 1) * 0.8 * 2) / 2);
        addFAToMarket(player);
        return true;
    }

    function ensureAIForeignSlots() {
        C.KBO_TEAMS.filter(isAIControlledTeam).forEach(team => {
            const roster = S.allTeamRosters[team] || (S.allTeamRosters[team] = []);
            const currentForeign = roster.filter(p => p.isForeign).sort((a, b) => getAIForeignPlayerRating(b) - getAIForeignPlayerRating(a));
            currentForeign.slice(FOREIGN_SLOT_LIMIT).forEach(player => {
                roster.splice(roster.findIndex(p => p.id === player.id), 1);
                player.contractYears = 0;
                player.retentionTeam = team;
                player.retentionYears = 1;
                player.foreignMarketYears = 0;
                player.foreignRejectedUntilYear = S.currentYear + 1;
                const pool = S.marketPool.foreign || (S.marketPool.foreign = []);
                if (!pool.some(p => p.id === player.id)) pool.push(player);
            });
            while (roster.filter(p => p.isForeign).length < FOREIGN_SLOT_LIMIT) {
                maintainAITeamRosterSize(team, 0, 44);
                let pool = S.marketPool.foreign || (S.marketPool.foreign = []);
                let available = pool.filter(p => p && !p.retentionTeam && (Number(p.foreignRejectedUntilYear) || 0) < S.currentYear)
                    .sort((a, b) => getAIForeignPlayerRating(b) - getAIForeignPlayerRating(a));
                let player = available[0];
                if (!player) {
                    const pos = U.pickRandom(C.POSITIONS);
                    const current = U.randInt(8, 10);
                    player = createPlayer(pos, U.randInt(25, 31), current, Math.min(11, current + U.randInt(0, 1)), true, false, false, '');
                    player.foreignMarketYears = 0;
                    pool.push(player);
                    available = [player];
                }

                while (!canAffordContract(team, 0, player.salary)) {
                    const weakestDomestic = roster.filter(p => !p.isForeign).sort((a, b) =>
                        (getAIForeignPlayerRating(a) - getAIForeignPlayerRating(b)) || ((Number(b.salary) || 0) - (Number(a.salary) || 0))
                    )[0];
                    if (!weakestDomestic || !releaseAIPlayerForRoster(team, weakestDomestic)) break;
                }
                if (!canAffordContract(team, 0, player.salary)) {
                    const room = getMaxTeamSalary(team) - getTeamSalary(team);
                    if (room >= 1) player.salary = Math.min(Number(player.salary) || 1, room);
                }
                if (!canAffordContract(team, 0, player.salary)) break;

                const poolIndex = pool.findIndex(p => p.id === player.id);
                if (poolIndex >= 0) pool.splice(poolIndex, 1);
                player.isForeign = true;
                player.isFA = false;
                player.contractYears = 1;
                player.retentionTeam = '';
                player.retentionYears = 0;
                player.foreignMarketYears = 0;
                player.tier = 1;
                recordTeamChange(player, team, S.currentYear);
                roster.push(player);
            }
            maintainAITeamRosterSize(team);
            autoAssignFirstTierForTeam(team);
        });
    }

    function ensureOverseasKoreans() {
        const overseasKoreans = [
            ['이정후', '외야수', 28, 10, 11, '샌프란시스코 자이언츠', false],
            ['김하성', '내야수', 31, 9, 10, '디트로이트 타이거스', false],
            ['김혜성', '내야수', 28, 8, 10, 'LA 다저스', false],
            ['송성문', '내야수', 31, 7, 9, '샌디에이고 파드리스', false],
            ['배지환', '내야수', 28, 6, 8, '밀워키 브루어스 (마이너)', true],
            ['박효준', '내야수', 31, 5, 7, '피츠버그 파이리츠 산하 마이너', true]
        ];
        const unaffiliated = S.postedPlayersMap['무소속'] || (S.postedPlayersMap['무소속'] = []);
        ['배지환', '박효준'].forEach(name => {
            C.KBO_TEAMS.forEach(team => {
                const list = S.postedPlayersMap[team] || [];
                const idx = list.findIndex(player => player.name === name);
                if (idx < 0) return;
                const [player] = list.splice(idx, 1);
                player.originTeam = '';
                player.returnPath = 'DRAFT';
                player.teamHistory = [];
                player.teamWarMap = {};
                player.teamWarRawMap = {};
                if (!unaffiliated.some(item => item.id === player.id)) unaffiliated.push(player);
            });
        });
        Object.entries(S.postedPlayersMap).forEach(([key, list]) => (list || []).forEach(player => {
            if (!player.returnPath) player.returnPath = player.isMLBReturn ? 'FA' : (key === '무소속' ? 'DRAFT' : 'POSTING');
            if (key !== '무소속' && !player.originTeam) player.originTeam = key;
            if (!Array.isArray(player.overseasHistory)) player.overseasHistory = [];
            if (player.mlbClub && !player.overseasHistory.some(stint => stint.active)) {
                player.mlbStartCurrent = Number.isFinite(Number(player.mlbStartCurrent)) ? Number(player.mlbStartCurrent) : Number(player.current) || 1;
                const abroadYears = Math.max(1, Number(player.mlbAbroadYears) || 1);
                recordOverseasStint(player, player.mlbClub, S.currentYear - abroadYears + 1);
                const active = player.overseasHistory.find(stint => stint.active);
                if (active) active.endYear = S.currentYear;
            }
        }));
        [...(S.marketPool?.fa || []), ...(S.marketPool?.foreign || [])].forEach(player => {
            if (!player.mlbClub || (player.overseasHistory || []).some(stint => stint.active)) return;
            if (!Array.isArray(player.overseasHistory)) player.overseasHistory = [];
            const abroadYears = Math.max(1, Number(player.mlbAbroadYears) || Number(player.postedMLBYears) || 1);
            recordOverseasStint(player, player.mlbClub, S.currentYear - abroadYears + 1);
            const active = player.overseasHistory.find(stint => stint.active);
            if (active) active.endYear = S.currentYear;
        });
        const existingNames = new Set(Object.values(S.postedPlayersMap).flat().concat(C.KBO_TEAMS.flatMap(team => S.allTeamRosters[team] || [])).map(player => player.name));
        overseasKoreans.forEach(([name, pos, age, current, potential, club, isMinor]) => {
            if (existingNames.has(name)) return;
            const team = isMinor ? '' : '키움 히어로즈';
            const mapKey = team || '무소속';
            const p = createPlayer(pos, age, current, potential, false, false, false, '', team);
            p.name = name; p.isMLBMinor = isMinor; p.noPostingReward = true; p.hasMLBBadge = false;
            p.originTeam = team;
            p.returnPath = isMinor ? 'DRAFT' : 'POSTING';
            p.mlbClub = club; p.postedMLBYears = isMinor ? 3 : 4; p.mlbAbroadYears = 0;
            p.mlbStartCurrent = current; recordOverseasStint(p, club, S.currentYear);
            p.salary = 0; p.contractYears = 0; p.tier = 0;
            if (!team) p.teamHistory = [];
            (S.postedPlayersMap[mapKey] || (S.postedPlayersMap[mapKey] = [])).push(p);
        });
    }

    function startNewWorld(isSingle) {
        S.isSingleMode = !!isSingle;
        S.isHost = true;
        S.currentYear = 2026;
        S.phase = 'Q1_READY';
        S.offseasonStage = 'DRAFT';
        S.seasonRevealStage = 0;
        S.gmLevel = 1;
        S.gmExp = 0;
        S.playoffCapBonus = 0;
        S.seasonHistory = [];
        S.awardsHistory = [];
        S.playerMovementLog = [];
        S.war50Leaderboard = [];
        S.teamCareerWarRecords = [];
        S.warScaleVersion = RULES.WAR.scaleVersion;
        S.teamDeadCapMap = {};
        S.teamLastSeasonCapPenaltyMap = {};
        S.directTradeUsedMap = {};
        S.emergencyRefillCountMap = {};
        S.aiOverCapYearsMap = {};
        S.aiTeamLifecycleMap = {};
        S.postedPlayersMap = {};
        S.postingCandidatesMap = {};
        S.teamHallOfFameMap = {};
        S.tradeProposalsMap = {};
        S.resignCandidatesMap = {};
        S.draftPool = [];
        S.faSignedCountMap = {};
        S.foreignSignedCountMap = {};
        S.draftPicksCountMap = {};
        S.draftPassedMap = {};
        S.marketPassedMap = { foreign: {}, fa: {} };
        S.marketTurnIdx = { foreign: 0, fa: 0 };
        S.psData = U.createInitialPsData();
        S.allTeamRosters = {};

        C.KBO_TEAMS.forEach(team => {
            S.allTeamRosters[team] = generateInitialRoster(team);
            autoAssignFirstTierForTeam(team);
            S.aiTeamLifecycleMap[team] = {
                phase: U.pickRandom(['WIN_NOW', 'BALANCED', 'REBUILD']),
                yearsInPhase: 0
            };
            S.draftPicksCountMap[team] = 0;
            S.draftPassedMap[team] = false;
            S.directTradeUsedMap[team] = false;
        });

        ensureOverseasKoreans();

        S.foreignDraftOrder = [...C.KBO_TEAMS].sort(() => Math.random() - 0.5);
        S.salaryCap = (C.TEAM_MARKET_SIZES[S.myTeamName] || { baseCap: 110 }).baseCap;
        generateMarketPool();
        ensureAIForeignSlots();
        resetStandings();

        logMsg(`<b>[${S.currentYear}년 v3.0 개막]</b> 10개 구단 선수단, 경험치(EXP)·노련함 시스템 및 정밀 WAR 엔진이 초기화되었습니다.`);
        alertPip(`${S.currentYear}년 시즌 개막 준비 완료`);
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    // ─── Quarterly Growth & Experience Gain ─────────────────────
    function processQuarterlyGrowth(qNum) {
        const levelUpMsgs = [];
        C.KBO_TEAMS.forEach(team => {
            const roster = S.allTeamRosters[team] || [];
            const legacy = getTeamLegacyBonuses(team);
            const cap = Math.max(1, getEffectiveCap(team));
            const capRoom = Math.max(0, cap - getTeamSalary(team));
            // Spare cap gives only a tiny growth nudge, capped at about +1 percentage point.
            const capGrowthBonus = Math.min(RULES.GROWTH.capRoomBonusMax, capRoom / cap * RULES.GROWTH.capRoomBonusAtFullCap);
            const growthBuff = (legacy.growthBonus || 0) + capGrowthBonus;

            // Build slot role lookup for EXP gain
            const slots = assignLineupSlotsForRoster(roster);
            const roleMap = {};
            slots.forEach(s => {
                if (s.player) roleMap[s.player.id] = { role: s.role, weight: s.weight };
            });

            roster.forEach(p => {
                const oldCurr = p.current;
                const oldPot = p.potential;
                if (p.isStarAwakened) p.potential = Math.min(15, Math.max(9, p.current, p.potential));
                const gap = p.potential - p.current;
                const legendBonus = p.isLegend ? 0.20 : 0.0;
                const starGrowthBonus = p.isStarAwakened ? 0.20 : 0.0;

                // 1) Ability Growth / Aging Curve
                if (p.age >= 18 && p.age <= 24) {
                    if (gap > 0) {
                        const prob = Math.min(0.82, 0.58 + gap * 0.065 + legendBonus * 0.5 + growthBuff + starGrowthBonus) / 3;
                        if (Math.random() < prob) {
                            p.current = Math.min(p.potential, p.current + 1);
                            p.peakCurrent = Math.max(p.peakCurrent || 0, p.current);
                            p.lastChangeReason = `⚡ Q${qNum} 유망주 성장 (+1)`;
                        }
                    }
                    const potentialDeclineChance = 0.008 + Math.max(0, p.age - 19) * 0.004;
                    const potentialGrowthChance = potentialDeclineChance * 0.85;
                    if (p.potential < 15 && Math.random() < potentialGrowthChance) {
                        p.potential += 1;
                        p.lastChangeReason = `🌱 Q${qNum} 어린 선수 잠재력 성장 (+1)`;
                    } else if (p.potential - p.current >= 2 && Math.random() < potentialDeclineChance) {
                        p.potential = Math.max(p.current, p.potential - 1);
                        p.lastChangeReason = `📉 Q${qNum} 어린 선수 잠재력 하락 (-1)`;
                    }
                } else if (p.age >= 25) {
                    if (p.age >= 26 && gap >= 2) {
                        const baseGrowthChance = p.age >= 40
                            ? 0.03
                            : p.age >= 35 ? Math.max(0.05, 0.13 - (p.age - 35) * 0.02) : 0.13;
                        const growthChance = baseGrowthChance * (p.isStarAwakened ? 1.35 : 1);
                        if (Math.random() < growthChance) {
                            p.current = Math.min(15, p.current + 1);
                            p.potential = Math.max(p.current, p.potential - 1);
                            p.peakCurrent = Math.max(p.peakCurrent || 0, p.current);
                            p.lastChangeReason = `🔄 Q${qNum} 기량 수렴 (+1 / 잠재 -1)`;
                        }
                    } else if (gap > 0) {
                        const ageGrowthScale = p.age >= 35 ? Math.max(0.25, 1 - (p.age - 35) * 0.12) : 1;
                        const prob = ((0.18 + gap * 0.035 + legendBonus * 0.4 + growthBuff + starGrowthBonus) / 3) * ageGrowthScale;
                        if (Math.random() < prob) {
                            p.current = Math.min(p.potential, p.current + 1);
                            p.peakCurrent = Math.max(p.peakCurrent || 0, p.current);
                            p.lastChangeReason = `⚡ Q${qNum} 전성기 만개 (+1)`;
                        }
                    }
                    if (p.age >= 30) {
                        const annualDeclineProb = p.age >= 40
                            ? Math.min(0.95, 0.80 + (p.age - 40) * 0.025)
                            : p.age >= 35
                                ? 0.52 + (p.age - 35) * 0.06
                                : Math.min(0.60, 0.12 + (p.age - 30) * 0.08);
                        const declineProb = annualDeclineProb / 4;
                        if (Math.random() < declineProb) {
                            const declineAmount = p.age >= 45 && Math.random() < 0.25 ? 2 : 1;
                            p.current = Math.max(1, p.current - declineAmount);
                            if (!p.isLegend) {
                                p.potential = Math.max(p.current, p.potential - declineAmount);
                                p.lastChangeReason = `📉 Q${qNum} 노화 에이징커브 (-${declineAmount})`;
                            } else {
                                p.lastChangeReason = `📉 Q${qNum} 노화 (⭐잠재보존)`;
                            }
                        }
                    }
                }

                // 2) Experience (EXP) gain based on actual role!
                const slotInfo = roleMap[p.id];
                let expGain;
                if (p.tier === 1 && slotInfo) {
                    if (slotInfo.role === '주전') expGain = U.randInt(28, 38) + Math.round(slotInfo.weight * 14);
                    else if (slotInfo.role === '후보') expGain = U.randInt(18, 26);
                    else expGain = U.randInt(10, 16);
                } else {
                    expGain = U.randInt(6, 12);
                }
                const leveledUp = grantPlayerExp(p, expGain);
                if (leveledUp && team === S.myTeamName && p.tier === 1) {
                    levelUpMsgs.push(`${p.name}(Lv.${p.expLevel})`);
                }

                if (p.current !== oldCurr || p.potential !== oldPot) {
                    if (!Array.isArray(p.growthHistory)) p.growthHistory = [];
                    p.growthHistory.push({
                        year: S.currentYear, qNum, oldCurr, newCurr: p.current,
                        oldPot, newPot: p.potential, reason: p.lastChangeReason, tier: p.tier
                    });
                    if (p.growthHistory.length > 8) p.growthHistory.shift();
                }
            });
        });

        applyMLBQuarterlyAging(qNum);

        if (levelUpMsgs.length > 0) {
            logMsg(`⭐ <b>[노련함 레벨업]</b> ${levelUpMsgs.slice(0, 8).join(', ')}${levelUpMsgs.length > 8 ? ` 외 ${levelUpMsgs.length - 8}명` : ''}`);
        }
    }

    function updateQuarterlyForm(player) {
        const form = U.round1(U.clamp(Number(player.form) || 0, -2, 1));
        const level = U.getExpInfo(player.exp).level;
        const recoveryChance = Math.min(0.32, 0.12 + Math.max(0, level - 1) * 0.018);
        let next = form;
        if (form !== 0 && Math.random() < recoveryChance) {
            next += form < 0 ? 0.1 : -0.1;
        } else if (Math.random() < 0.16) {
            next += Math.random() < 0.5 ? -0.1 : 0.1;
        }
        player.form = U.round1(U.clamp(next, -2, 1));
    }

    function updateSeasonEndForm(players) {
        const uniquePlayers = new Map((players || []).filter(Boolean).map(player => [player.id, player]));
        uniquePlayers.forEach(player => {
            const form = U.round1(U.clamp(Number(player.form) || 0, -2, 1));
            if (Math.random() >= 0.8) { player.form = form; return; }
            const level = U.getExpInfo(player.exp).level;
            const recoveryChance = form === 0 ? 0 : Math.min(0.82, 0.56 + Math.max(0, level - 1) * 0.025);
            const towardCenter = form !== 0 && Math.random() < recoveryChance;
            const direction = towardCenter ? -Math.sign(form) : (Math.random() < 0.5 ? -1 : 1);
            const amount = U.randInt(2, 6) / 10;
            player.form = U.round1(U.clamp(form + direction * amount, -2, 1));
        });
    }

    // ─── Precision WAR Calculation (Uses Lineup Slots + EXP Split!) ──
    function applyMLBQuarterlyAging(qNum) {
        Object.values(S.postedPlayersMap).forEach(players => {
            (players || []).forEach(p => {
                if (p.age >= 18 && p.age <= 24) {
                    const oldCurr = p.current;
                    const oldPot = p.potential;
                    const declineChance = 0.008 + Math.max(0, p.age - 19) * 0.004;
                    if (p.potential < 15 && Math.random() < declineChance * 0.85) {
                        p.potential += 1;
                        p.lastChangeReason = `🌱 Q${qNum} 해외 유망주 잠재력 성장 (+1)`;
                    } else if (p.potential - p.current >= 2 && Math.random() < declineChance) {
                        p.potential = Math.max(p.current, p.potential - 1);
                        p.lastChangeReason = `📉 Q${qNum} 해외 유망주 잠재력 하락 (-1)`;
                    }
                    if (p.current !== oldCurr || p.potential !== oldPot) {
                        if (!Array.isArray(p.growthHistory)) p.growthHistory = [];
                        p.growthHistory.push({ year: S.currentYear, qNum, oldCurr, newCurr: p.current, oldPot, newPot: p.potential, reason: p.lastChangeReason, tier: 0 });
                        if (p.growthHistory.length > 8) p.growthHistory.shift();
                    }
                    return;
                }
                if (p.age < 30) return;
                const oldCurr = p.current;
                const oldPot = p.potential;
                const annualDeclineProb = p.age >= 40
                    ? Math.min(0.95, 0.80 + (p.age - 40) * 0.025)
                    : p.age >= 35
                        ? 0.52 + (p.age - 35) * 0.06
                        : Math.min(0.60, 0.12 + (p.age - 30) * 0.08);
                if (Math.random() < annualDeclineProb / 4) {
                    const declineAmount = p.age >= 45 && Math.random() < 0.25 ? 2 : 1;
                    p.current = Math.max(1, p.current - declineAmount);
                    if (!p.isLegend) p.potential = Math.max(p.current, p.potential - declineAmount);
                    p.lastChangeReason = `📉 MLB 노화 에이징커브 (-${declineAmount})`;
                }
                if (p.current !== oldCurr || p.potential !== oldPot) {
                    if (!Array.isArray(p.growthHistory)) p.growthHistory = [];
                    p.growthHistory.push({
                        year: S.currentYear, qNum, oldCurr, newCurr: p.current,
                        oldPot, newPot: p.potential, reason: p.lastChangeReason, tier: 0
                    });
                    if (p.growthHistory.length > 8) p.growthHistory.shift();
                }
            });
        });
    }

    function accrueWar(qNum) {
        // 분기별 WAR를 계산합니다. 배율은 game-rules.js에서 관리해 수치 조정과 계산식을 분리합니다.
        C.KBO_TEAMS.forEach(team => {
            const roster = S.allTeamRosters[team] || [];
            const slots = assignLineupSlotsForRoster(roster);

            // Calculate group weight totals to normalize shares cleanly
            const groupTot = { '선발': 0, '불펜': 0, '포수': 0, '내야수': 0, '외야수': 0 };
            slots.forEach(slot => {
                if (!slot.player) return;
                const g = slot.group === '지명타자' ? '내야수' : slot.group;
                groupTot[g] = (groupTot[g] || 0) + slot.weight;
            });

            slots.forEach(slot => {
                const p = slot.player;
                if (!p) return;
                const g = slot.group === '지명타자' ? '내야수' : slot.group;
                const tot = groupTot[g] || 1;
                const share = slot.weight / tot;
                const posW = C.POS_WEIGHTS[g] || 0.15;

                // Split Ability WAR vs Veteran EXP WAR (Raw floating-point -> NO rounding drift!)
                const scale = share * posW * RULES.WAR.scale;
                const abilityWar = ((Number(p.current) || 1) + (Number(p.form) || 0) - 4) * scale;
                const expWar = (Number(p.veteranBonus) || 0) * scale;
                const totalWar = Math.max(-0.32, abilityWar + expWar);

                p.warSeasonRaw = (Number(p.warSeasonRaw) || 0) + totalWar;
                p.warCareerRaw = (Number(p.warCareerRaw) || 0) + totalWar;
                p.warExpSeasonRaw = (Number(p.warExpSeasonRaw) || 0) + expWar;
                p.warExpCareerRaw = (Number(p.warExpCareerRaw) || 0) + expWar;

                p.warSeason = U.round1(p.warSeasonRaw);
                p.warCareer = U.round1(p.warCareerRaw);
                p.warExpSeason = U.round1(p.warExpSeasonRaw);
                p.warExpCareer = U.round1(p.warExpCareerRaw);

                if (!p.teamWarMap) p.teamWarMap = {};
                if (!p.teamWarRawMap) p.teamWarRawMap = Object.fromEntries(Object.entries(p.teamWarMap).map(([club, war]) => [club, Number(war) || 0]));
                p.teamWarRawMap[team] = (Number(p.teamWarRawMap[team]) || 0) + totalWar;
                p.teamWarMap[team] = U.round1(p.teamWarRawMap[team]);
                if (Object.values(p.teamWarMap).some(war => Math.abs(Number(war) || 0) > 0)) {
                    if (!Array.isArray(S.teamCareerWarRecords)) S.teamCareerWarRecords = [];
                    const recordIndex = S.teamCareerWarRecords.findIndex(saved => saved.id === p.id);
                    const record = { ...p, currentTeam: team };
                    if (recordIndex >= 0) S.teamCareerWarRecords[recordIndex] = record;
                    else S.teamCareerWarRecords.push(record);
                }

                if (!Array.isArray(p.yearlyStats)) p.yearlyStats = [];
                let yr = p.yearlyStats.find(s => s.year === S.currentYear);
                if (!yr) {
                    yr = {
                        year: S.currentYear, team, teamSegments: [], current: p.current, potential: p.potential,
                        expLevel: p.expLevel, war: 0, expWar: 0
                    };
                    p.yearlyStats.push(yr);
                } else {
                    yr.current = p.current;
                    yr.potential = p.potential;
                    yr.expLevel = p.expLevel;
                    yr.war = p.warSeason;
                    yr.expWar = p.warExpSeason;
                }
                if (!Array.isArray(yr.teamSegments)) {
                    yr.teamSegments = [{ team: yr.team || team, war: Number(yr.war) || 0, warRaw: Number(yr.war) || 0, quarters: 1 }];
                }
                let segment = yr.teamSegments.find(s => s.team === team);
                if (!segment) {
                    segment = { team, war: 0, warRaw: 0, quarters: 0 };
                    yr.teamSegments.push(segment);
                }
                segment.warRaw = (Number(segment.warRaw) || Number(segment.war) || 0) + totalWar;
                segment.war = U.round1(segment.warRaw);
                segment.quarters = (Number(segment.quarters) || 0) + 1;
                if (!Array.isArray(segment.quarterNumbers)) segment.quarterNumbers = [];
                if (!segment.quarterNumbers.includes(qNum)) segment.quarterNumbers.push(qNum);
                yr.team = yr.teamSegments.length === 1 ? team : yr.teamSegments.map(s => s.team).join(' / ');
                yr.war = p.warSeason;
                yr.expWar = p.warExpSeason;
                // Rounded team segments must sum to the same one-decimal annual WAR shown in the player card.
                const segmentTotal = yr.teamSegments.reduce((sum, item) => sum + (Number(item.war) || 0), 0);
                const lastSegment = yr.teamSegments[yr.teamSegments.length - 1];
                if (lastSegment) lastSegment.war = U.round1((Number(lastSegment.war) || 0) + p.warSeason - segmentTotal);
                const tenure = (p.teamHistory || []).at(-1);
                if (tenure && tenure.team === team) {
                    tenure.endYear = S.currentYear;
                    tenure.endQuarter = Math.max(Number(tenure.startQuarter) || 1, Number(qNum) || 1);
                }

                checkHallOfFameMilestone(team, p);
                updateStoredLegacyWar(p);
                if (p.warCareer >= 50) {
                    if (!Array.isArray(S.war50Leaderboard)) S.war50Leaderboard = [];
                    const archiveIndex = S.war50Leaderboard.findIndex(saved => saved.id === p.id);
                    const archiveRecord = { ...p, currentTeam: team };
                    if (archiveIndex >= 0) S.war50Leaderboard[archiveIndex] = archiveRecord;
                    else S.war50Leaderboard.push(archiveRecord);
                }
            });
        });
    }

    function updateStoredLegacyWar(player) {
        Object.entries(S.teamHallOfFameMap || {}).forEach(([team, honors]) => {
            [...(honors.hallOfFame || []), ...(honors.retiredNumbers || [])].forEach(entry => {
                if (entry.id !== player.id) return;
                entry.careerWar = Number(player.warCareer) || 0;
                if (player.teamWarMap && player.teamWarMap[team] != null) entry.teamWar = Number(player.teamWarMap[team]) || 0;
            });
        });
    }

    function checkHallOfFameMilestone(team, p) {
        if (!S.teamHallOfFameMap[team]) {
            S.teamHallOfFameMap[team] = { retiredNumbers: [], hallOfFame: [], mlbAlumni: [] };
        }
        const hof = S.teamHallOfFameMap[team];
        const teamWar = (p.teamWarMap && p.teamWarMap[team] != null) ? p.teamWarMap[team] : (p.warCareer || 0);
        hof.retiredNumbers = Array.isArray(hof.retiredNumbers) ? hof.retiredNumbers : [];
        hof.hallOfFame = Array.isArray(hof.hallOfFame) ? hof.hallOfFame : [];

        if (teamWar >= 100) {
            hof.hallOfFame = (hof.hallOfFame || []).filter(x => x.id !== p.id);
            const retired = hof.retiredNumbers.find(x => x.id === p.id);
            if (retired) {
                retired.teamWar = teamWar;
                retired.careerWar = Number(p.warCareer) || 0;
                retired.name = p.name;
                retired.position = p.position;
                retired.isLegend = !!p.isLegend;
            } else hof.retiredNumbers.push({ id: p.id, name: p.name, position: p.position, teamWar, careerWar: Number(p.warCareer) || 0, year: S.currentYear, isLegend: !!p.isLegend });
            p.retiredTeamNames = Array.isArray(p.retiredTeamNames) ? p.retiredTeamNames : [];
            if (!p.retiredTeamNames.includes(team)) p.retiredTeamNames.push(team);
            if (team === S.myTeamName && !retired) {
                logMsg(`🥇 <b>[영구결번 지정]</b> [${team}] ${p.name} (팀 누적 WAR ${teamWar.toFixed(1)})`);
            }
        }

        if (teamWar >= 50 && teamWar < 100 && !hof.retiredNumbers.some(x => x.id === p.id)) {
            const hallEntry = hof.hallOfFame.find(x => x.id === p.id);
            if (hallEntry) {
                hallEntry.teamWar = teamWar;
                hallEntry.careerWar = Number(p.warCareer) || 0;
                hallEntry.name = p.name;
                hallEntry.position = p.position;
                hallEntry.isLegend = !!p.isLegend;
            } else hof.hallOfFame.push({ id: p.id, name: p.name, position: p.position, teamWar, careerWar: Number(p.warCareer) || 0, year: S.currentYear, isLegend: !!p.isLegend });
            if (team === S.myTeamName && !hallEntry) {
                logMsg(`🏛️ <b>[명예의 전당 헌액]</b> [${team}] ${p.name} (팀 누적 WAR ${teamWar.toFixed(1)})`);
            }
        }
    }

    // ─── Quarter Simulation ─────────────────────────────────────
    function simulateQuarter(qNum) {
        if (!S.isHost) {
            alert('시즌 진행은 Host(방장)만 수행할 수 있습니다.');
            return;
        }
        if (root.BGM.UI && root.BGM.UI.playChimeSound) root.BGM.UI.playChimeSound();
        if (root.BGM.Net) root.BGM.Net.resetAllReadies();

        C.KBO_TEAMS.forEach(t => {
            autoFillMissingPlayersForTeam(t);
            maintainAITeamRosterSize(t);
            (S.allTeamRosters[t] || []).forEach(updateQuarterlyForm);
            autoAssignFirstTierForTeam(t);
        });
        processQuarterlyGrowth(qNum);
        C.KBO_TEAMS.forEach(autoAssignFirstTierForTeam);
        accrueWar(qNum);

        // Update team power breakdown (Ability + Veteran EXP bonus)
        S.standings.forEach(t => {
            const pw = calculateTeamPowerBreakdown(S.allTeamRosters[t.name] || []);
            t.powerNum = pw.overallNum;
            t.gamePowerNum = pw.gamePowerNum;
            t.rawPowerNum = pw.rawOverallNum;
            t.expBonus = pw.expBonusOverall;
            t.avgExpLv = pw.avgExpLevel;
        });

        // Each quarter has 48 games per team: five games against every club,
        // plus one extra against three opponents in a balanced 3-regular schedule.
        for (let i = 0; i < S.standings.length; i++) {
            for (let j = i + 1; j < S.standings.length; j++) {
                const teamCount = S.standings.length;
                const gap = j - i;
                const games = 5 + (gap === 1 || gap === teamCount - 1 || gap === teamCount / 2 ? 1 : 0);
                const pA = Math.max(1, S.standings[i].gamePowerNum ?? S.standings[i].powerNum);
                const pB = Math.max(1, S.standings[j].gamePowerNum ?? S.standings[j].powerNum);
                const a3 = Math.pow(pA, 3);
                const b3 = Math.pow(pB, 3);
                const probA = U.clamp(a3 / (a3 + b3), 0.05, 0.95);

                for (let g = 0; g < games; g++) {
                    const r = Math.random();
                    if (r < probA - 0.02) { S.standings[i].wins++; S.standings[j].losses++; }
                    else if (r > probA + 0.02) { S.standings[j].wins++; S.standings[i].losses++; }
                    else { S.standings[i].draws++; S.standings[j].draws++; }
                }
            }
        }

        // Safe win rate calculation & stable tie-breaker sort
        S.standings.forEach(t => { t.rate = U.formatWinRate(t.wins, t.losses); });
        S.standings.sort((a, b) => {
            const rDiff = U.safeWinRateNum(b.wins, b.losses) - U.safeWinRateNum(a.wins, a.losses);
            if (Math.abs(rDiff) > 1e-6) return rDiff;
            return (b.wins - a.wins) || (b.powerNum - a.powerNum);
        });

        if (qNum <= 2) {
            S.phase = `TRADE_${qNum}`;
            generateCPUTradeProposals(qNum);
            runAIToAITrades(qNum);
            const gameEnd = qNum * 48;
            logMsg(`<b>[${qNum}분기 (${gameEnd}G) 완료]</b> 기량·경험치(노련함)·WAR 및 팀 전력 갱신 완료!`);
            alertPip(`${qNum}분기 (${gameEnd}G) 완료! 트레이드 검토 가능`);
        } else {
            S.phase = 'PS_READY';
            logMsg(`<b>[3분기 (144G 정규시즌) 완료]</b> 1위: <b>${S.standings[0].name}</b> (${S.standings[0].wins}승 ${S.standings[0].losses}패)! 포스트시즌을 개막하세요.`);
            alertPip(`정규시즌 종료! 포스트시즌 개막`);
        }

        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    // ─── Postseason ─────────────────────────────────────────────
    function awardPostseasonExp(teamNames, amount) {
        teamNames.forEach(team => {
            (S.allTeamRosters[team] || []).forEach(p => {
                if (p.tier === 1) grantPlayerExp(p, amount);
            });
        });
    }

    function computeSeasonAwards() {
        const allTier1 = [];
        C.KBO_TEAMS.forEach(team => {
            (S.allTeamRosters[team] || []).forEach(p => {
                if (p.tier === 1) allTier1.push({ p, team });
            });
        });
        if (allTier1.length === 0) return null;

        const byWar = (a, b) => (b.p.warSeasonRaw || 0) - (a.p.warSeasonRaw || 0);
        const topItem = [...allTier1].sort(byWar)[0];

        // Rookie of the year: age <= 23 or first 2 years tenure
        const rookies = allTier1
            .filter(({ p }) => {
                const debutYear = Number(p.debutYear) || (S.currentYear - Math.max(0, (p.teamTenure || 1) - 1));
                return p.age < 25 && S.currentYear >= debutYear && S.currentYear <= debutYear + 1 && !p.isForeign;
            })
            .sort(byWar);
        const royItem = rookies[0] || null;

        // Golden Gloves: one each for starting pitchers/catchers, several for
        // infielders/outfielders, and none for relievers.
        const ggSlots = [['선발', 1], ['포수', 1], ['내야수', 4], ['외야수', 3]];
        const goldenGloves = ggSlots.flatMap(([pos, count]) => allTier1.filter(({ p }) => p.position === pos)
            .sort(byWar).slice(0, count).map(({ p, team }) => {
                p.ggWins = (p.ggWins || 0) + 1;
                return { position: pos, name: p.name, team, war: U.round1(p.warSeasonRaw || 0), expLevel: p.expLevel || 1 };
            }));
        const alreadyAwarded = new Set(goldenGloves.map(item => `${item.team}:${item.name}`));
        const dhCandidate = allTier1.filter(({ p, team }) => !['선발', '불펜'].includes(p.position) && !alreadyAwarded.has(`${team}:${p.name}`)).sort(byWar)[0];
        if (dhCandidate) {
            dhCandidate.p.ggWins = (dhCandidate.p.ggWins || 0) + 1;
            goldenGloves.push({ position: '지명타자', name: dhCandidate.p.name, team: dhCandidate.team, war: U.round1(dhCandidate.p.warSeasonRaw || 0), expLevel: dhCandidate.p.expLevel || 1 });
        }

        const awardRecord = {
            year: S.currentYear,
            playoffs: S.psData ? {
                top5: (S.psData.top5 || []).map(team => team.name),
                champion: S.psData.ksWinner,
                runnerUp: S.psData.ksRunnerUp,
                playoffWinner: S.psData.poWinner,
                playoffLoser: S.psData.poLoser,
                semiWinner: S.psData.semiWinner,
                semiLoser: S.psData.semiPoLoser,
                wildCardWinner: S.psData.wcWinner,
                wildCardLoser: S.psData.wcLoser
            } : null,
            mvp: topItem ? {
                name: topItem.p.name,
                team: topItem.team,
                position: topItem.p.position,
                war: U.round1(topItem.p.warSeasonRaw || 0),
                expLevel: topItem.p.expLevel || 1
            } : null,
            roy: royItem ? {
                name: royItem.p.name,
                team: royItem.team,
                position: royItem.p.position,
                war: U.round1(royItem.p.warSeasonRaw || 0),
                expLevel: royItem.p.expLevel || 1
            } : null,
            goldenGloves
        };

        if (!Array.isArray(S.awardsHistory)) S.awardsHistory = [];
        S.awardsHistory = S.awardsHistory.filter(a => a.year !== S.currentYear);
        S.awardsHistory.unshift(awardRecord);

        if (awardRecord.mvp) {
            logMsg(`🏆 <b>[${S.currentYear} 정규시즌 MVP]</b> ${awardRecord.mvp.team} <b>${awardRecord.mvp.name}</b> (${awardRecord.mvp.position}, WAR ${awardRecord.mvp.war.toFixed(1)})`);
        }
        if (awardRecord.roy) {
            logMsg(`🌟 <b>[${S.currentYear} 신인왕]</b> ${awardRecord.roy.team} <b>${awardRecord.roy.name}</b> (${awardRecord.roy.position}, WAR ${awardRecord.roy.war.toFixed(1)})`);
        }
        return awardRecord;
    }

    function advancePostseason() {
        if (!S.isHost) return;
        C.KBO_TEAMS.forEach(autoAssignFirstTierForTeam);
        if (root.BGM.UI && root.BGM.UI.playChimeSound) root.BGM.UI.playChimeSound();
        if (root.BGM.Net) root.BGM.Net.resetAllReadies();

        if (S.phase === 'PS_READY') {
            const top5Objs = S.standings.slice(0, 5).map(t => ({ name: t.name, powerNum: t.gamePowerNum ?? t.powerNum }));
            S.psData = {
                top5: top5Objs, currentRound: 'WC', gameNum: 1,
                teamA: top5Objs[3], teamB: top5Objs[4], winsA: 1, winsB: 0, targetWins: 2,
                wcWinner: null, wcLoser: null, semiWinner: null, semiPoLoser: null,
                poWinner: null, poLoser: null, ksWinner: null, ksRunnerUp: null
            };
            S.phase = 'PS_IN_PROGRESS';
            logMsg(`🏆 <b>${S.currentYear} KBO 포스트시즌 개막!</b> (${top5Objs.map((t, i) => `${i + 1}위 ${t.name}`).join(' · ')})`);
            logMsg(`⚾ <b>[와일드카드]</b> 4위 ${top5Objs[3].name}(1승 우위) vs 5위 ${top5Objs[4].name}`);
            alertPip('와일드카드 결정전 개막');
            if (root.BGM.Net) root.BGM.Net.broadcastGameState();
            return;
        }

        if (S.phase !== 'PS_IN_PROGRESS') return;

        const ps = S.psData;
        const rName = C.ROUND_NAMES[ps.currentRound] || '포스트시즌';
        const pA = Math.pow(Math.max(1, ps.teamA.powerNum), 3);
        const pB = Math.pow(Math.max(1, ps.teamB.powerNum), 3);
        const isAWin = Math.random() < (pA / (pA + pB));
        const winner = isAWin ? ps.teamA : ps.teamB;
        if (isAWin) ps.winsA++; else ps.winsB++;

        logMsg(`⚾ <b>[${rName} ${ps.gameNum}차전]</b> <b>${winner.name}</b> 승 (${ps.teamA.name} ${ps.winsA} - ${ps.winsB} ${ps.teamB.name})`);
        ps.gameNum++;

        let sWin = null, sLose = null;
        if (ps.winsA >= ps.targetWins) { sWin = ps.teamA; sLose = ps.teamB; }
        else if (ps.winsB >= ps.targetWins) { sWin = ps.teamB; sLose = ps.teamA; }

        if (sWin) {
            logMsg(`🎉 <b>[${rName} 종료]</b> <b>${sWin.name}</b> 진출! (${sLose.name} 탈락)`);
            if (ps.currentRound === 'WC') {
                awardPostseasonExp([sWin.name, sLose.name], 18);
                ps.wcWinner = sWin.name; ps.wcLoser = sLose.name;
                ps.currentRound = 'SEMI'; ps.gameNum = 1;
                ps.teamA = ps.top5[2]; ps.teamB = sWin; ps.winsA = 0; ps.winsB = 0; ps.targetWins = 3;
                alertPip(`준플레이오프: ${ps.teamA.name} vs ${ps.teamB.name}`);
            } else if (ps.currentRound === 'SEMI') {
                awardPostseasonExp([sWin.name, sLose.name], 24);
                ps.semiWinner = sWin.name; ps.semiPoLoser = sLose.name;
                ps.currentRound = 'PO'; ps.gameNum = 1;
                ps.teamA = ps.top5[1]; ps.teamB = sWin; ps.winsA = 0; ps.winsB = 0; ps.targetWins = 3;
                alertPip(`플레이오프: ${ps.teamA.name} vs ${ps.teamB.name}`);
            } else if (ps.currentRound === 'PO') {
                awardPostseasonExp([sWin.name, sLose.name], 30);
                ps.poWinner = sWin.name; ps.poLoser = sLose.name;
                ps.currentRound = 'KS'; ps.gameNum = 1;
                ps.teamA = ps.top5[0]; ps.teamB = sWin; ps.winsA = 0; ps.winsB = 0; ps.targetWins = 4;
                alertPip(`한국시리즈: ${ps.teamA.name} vs ${ps.teamB.name}`);
            } else if (ps.currentRound === 'KS') {
                awardPostseasonExp([sWin.name], 50);
                awardPostseasonExp([sLose.name], 32);
                ps.ksWinner = sWin.name; ps.ksRunnerUp = sLose.name;
                logMsg(`👑 <b>[${S.currentYear} 한국시리즈 최종 우승]</b> <b>${sWin.name}</b>! (1군 선수단 우승 경험치 +50 EXP)`);
                alertPip(`🏆 ${S.currentYear} 우승: ${sWin.name}!`);

                (S.allTeamRosters[sWin.name] || []).forEach(p => {
                    if (!Array.isArray(p.championships)) p.championships = [];
                    p.championships.push(`${S.currentYear} ${sWin.name}`);
                });

                S.standings.forEach((t, idx) => {
                    const grade = calculateTeamPowerBreakdown(S.allTeamRosters[t.name] || []).overallGrade;
                    let psRes = '정규시즌 종료';
                    if (t.name === ps.ksWinner) psRes = '🏆 한국시리즈 우승';
                    else if (t.name === ps.ksRunnerUp) psRes = '🥈 한국시리즈 준우승';
                    else if (t.name === ps.poLoser) psRes = '플레이오프 탈락';
                    else if (t.name === ps.semiPoLoser) psRes = '준플레이오프 탈락';
                    else if (t.name === ps.wcLoser) psRes = '와일드카드 탈락';

                    const hp = S.playersInRoom.find(p => p.teamName === t.name);
                    S.seasonHistory.push({
                        teamName: t.name,
                        gmName: hp ? hp.name : '컴퓨터 AI',
                        isHuman: !!hp,
                        year: S.currentYear,
                        rankNum: idx + 1,
                        wins: t.wins, losses: t.losses, draws: t.draws,
                        isWinner: t.name === ps.ksWinner,
                        isRunnerUp: t.name === ps.ksRunnerUp,
                        rankText: `${idx + 1}위 (${psRes})`,
                        power: grade,
                        level: hp ? `Lv.${S.gmLevel}` : 'AI'
                    });
                });

                const myRank = S.standings.findIndex(t => t.name === S.myTeamName) + 1;
                if (S.myTeamName === ps.ksWinner) grantGMExp(40, '한국시리즈 최종 우승!');
                else if (S.myTeamName === ps.ksRunnerUp) grantGMExp(20, '한국시리즈 준우승!');
                else if (myRank <= 5) grantGMExp(10, `가을야구 진출 (${myRank}위)`);
                else grantGMExp(5, '정규시즌 완주');

                if (getMyTotalSalary() <= getEffectiveCap(S.myTeamName) && (S.teamDeadCapMap[S.myTeamName] || 0) === 0) {
                    grantGMExp(5, '샐러리캡 건전성 우수 구단 보너스');
                }
                const legacy = getTeamLegacyBonuses(S.myTeamName);
                if (legacy.expBonus > 0) grantGMExp(legacy.expBonus, '구단 레거시 영구 EXP 보너스');

                const seasonAwards = computeSeasonAwards();
                applyNextSeasonCapPenalties();
                S.postingCandidatesMap = {};
                C.KBO_TEAMS.forEach(team => {
                    const candidates = (S.allTeamRosters[team] || []).filter(p => {
                        const remainingAfterOffseason = Math.max(0, (Number(p.contractYears) || 0) - 1);
                        const rating = Number(p.current) || 0;
                        const postingChance = Math.min(RULES.POSTING.maxChance,
                            RULES.POSTING.baseChance + Math.max(0, rating - RULES.POSTING.minimumRating) * RULES.POSTING.chancePerRatingAboveMinimum);
            return !p.isForeign && !p.isInternalFA && !p.hasMLBBadge && rating >= RULES.POSTING.minimumRating &&
                            remainingAfterOffseason <= RULES.POSTING.maxRemainingContractYears && Math.random() < postingChance;
                    });
                    S.postingCandidatesMap[team] = candidates.map(p => ({ ...p }));
                });
                const ggHeadline = (seasonAwards.goldenGloves || []).slice(0, 3).map(g => `${g.position} ${g.name}`).join(' · ');
                S.seasonRevealStage = 0;
                alertPip(`🏆 ${S.currentYear} 시즌 종료! 한국시리즈 우승 ${ps.ksWinner} · 준우승 ${ps.ksRunnerUp}. 시즌 탭에서 골든글러브와 MVP를 차례로 발표하세요.`);
                S.phase = 'OFFSEASON_READY';
            }
        }
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    // ─── Trade Valuation & Proposals (Includes EXP Value!) ──────
    function calculateTradeValue(p) {
        if (!p) return 0;
        const expectedSalary = C.MARKET_SALARY_TABLE[Math.round(p.current)] || Math.max(1, p.current * 0.6);
        const eff = U.getEffectiveRating(p);
        const currScore = Math.pow(eff, 1.45) * 7.5;
        const potGap = Math.max(0, p.potential - p.current);

        let ageFactor = 1.0, potFactor = 4.0;
        if (p.age <= 23) { ageFactor = 1.35; potFactor = 8.0; }
        else if (p.age <= 26) { ageFactor = 1.20; potFactor = 6.0; }
        else if (p.age <= 29) { ageFactor = 1.00; potFactor = 3.5; }
        else if (p.age <= 32) { ageFactor = 0.85; potFactor = 1.5; }
        else { ageFactor = Math.max(0.35, 0.85 - (p.age - 32) * 0.12); potFactor = 0.5; }

        const baseVal = (currScore + potGap * potFactor) * ageFactor;
        const cYears = U.clamp(p.contractYears || 1, 1, 4);
        const totalSurplus = (expectedSalary - p.salary) * cYears;
        const salMult = totalSurplus >= 0
            ? Math.min(1.80, 1.0 + totalSurplus * 0.05)
            : Math.max(0.05, 1.0 + totalSurplus * 0.075);

        return Math.max(1, Math.round(baseVal * salMult * (p.isLegend ? 1.15 : 1.0)));
    }

    function isTradeable(p) {
        return p && !p.isForeign && !p.isUntradeable && !(p.isFA && p.contractYears >= 2 && p.teamTenure <= 1);
    }

    function runAIToAITrades(qNum) {
        const humanTeams = new Set(S.playersInRoom.length > 0 ? S.playersInRoom.map(p => p.teamName) : [S.myTeamName]);
        const aiTeams = C.KBO_TEAMS.filter(t => !humanTeams.has(t));
        if (aiTeams.length < 2) return;

        const tradesCount = Math.random() < 0.65 ? 1 : 2;
        for (let k = 0; k < tradesCount; k++) {
            const shuffled = [...aiTeams].sort(() => Math.random() - 0.5);
            const tA = shuffled[0], tB = shuffled[1];
            const poolA = (S.allTeamRosters[tA] || []).filter(isTradeable);
            const poolB = (S.allTeamRosters[tB] || []).filter(isTradeable);
            if (poolA.length === 0 || poolB.length === 0) continue;

            const pA = U.pickRandom(poolA);
            const vA = calculateTradeValue(pA);
            const matchB = poolB
                .map(p => ({ p, v: calculateTradeValue(p) }))
                .sort((a, b) => Math.abs(a.v - vA) - Math.abs(b.v - vA))[0];
            if (!matchB || Math.abs(matchB.v - vA) > Math.max(30, vA * 0.25)) continue;

            const pB = matchB.p;
            const rA = S.allTeamRosters[tA], rB = S.allTeamRosters[tB];
            const iA = rA.findIndex(x => x.id === pA.id);
            const iB = rB.findIndex(x => x.id === pB.id);
            if (iA === -1 || iB === -1) continue;

            rA.splice(iA, 1);
            rB.splice(iB, 1);
            recordTeamChange(pA, tB, S.currentYear);
            recordTeamChange(pB, tA, S.currentYear);
            recordPlayerMovement(tA, tB, [pA], [pB]);
            rA.push(pB);
            rB.push(pA);
            autoAssignFirstTierForTeam(tA);
            autoAssignFirstTierForTeam(tB);
            logMsg(`🔁 <b>[Q${qNum} 구단간 트레이드]</b> ${tA} <b>${pA.name}</b> ↔ ${tB} <b>${pB.name}</b>`);
        }
    }

    function generateCPUTradeProposals(qNum = 1) {
        if (!S.isHost) return;
        // 각 분기 새 제안으로 교체합니다. 2분기 진입 시 1분기 대기 제안은 만료됩니다.
        if (qNum === 1 || qNum === 2) S.tradeProposalsMap = {};
        const humanTeams = new Set(S.playersInRoom.length > 0 ? S.playersInRoom.map(p => p.teamName) : [S.myTeamName]);

        humanTeams.forEach(myTeam => {
            const myRoster = S.allTeamRosters[myTeam] || [];
            const myPool = myRoster.filter(isTradeable);
            const proposals = S.tradeProposalsMap[myTeam] || [];
            const usedMyIds = new Set(proposals.flatMap(tr => (tr.givePlayers || [tr.give]).filter(Boolean).map(p => p.id)));
            const usedAIIdsByTeam = {};
            proposals.forEach(tr => {
                if (!usedAIIdsByTeam[tr.fromTeam]) usedAIIdsByTeam[tr.fromTeam] = new Set();
                if (tr.receive) usedAIIdsByTeam[tr.fromTeam].add(tr.receive.id);
            });
            // Never include other human players' teams in AI trade proposals
            const otherTeams = C.KBO_TEAMS.filter(t => !humanTeams.has(t));

            for (let i = 0; i < 4 && myPool.some(p => !usedMyIds.has(p.id)); i++) {
                const availableTeams = otherTeams.filter(team =>
                    (S.allTeamRosters[team] || []).some(p => isTradeable(p) && !(usedAIIdsByTeam[team] || new Set()).has(p.id))
                );
                if (availableTeams.length === 0) break;
                const targetTeam = U.pickRandom(availableTeams);
                const aiPool = (S.allTeamRosters[targetTeam] || []).filter(p => isTradeable(p) && !(usedAIIdsByTeam[targetTeam] || new Set()).has(p.id));

                const eligibleMy = myPool.filter(p => !usedMyIds.has(p.id));
                const isTwoForOne = myRoster.length > 35 && eligibleMy.length >= 2 && Math.random() < 0.5;
                const givePlayers = [];
                const giveCount = isTwoForOne ? 2 : 1;
                for (let n = 0; n < giveCount; n++) {
                    const candidates = eligibleMy.filter(p => !givePlayers.some(given => given.id === p.id));
                    if (candidates.length === 0) break;
                    givePlayers.push(U.pickRandom(candidates));
                }
                if (givePlayers.length !== giveCount) continue;
                const rawGiveVal = givePlayers.reduce((sum, p) => sum + calculateTradeValue(p), 0);
                const giveVal = Math.max(1, Math.round(rawGiveVal * (isTwoForOne ? 0.8 : 1)));
                const sortedAI = [...aiPool].sort((a, b) => Math.abs(calculateTradeValue(a) - giveVal) - Math.abs(calculateTradeValue(b) - giveVal));
                const aiP = sortedAI[0];
                if (!aiP) continue;
                givePlayers.forEach(p => usedMyIds.add(p.id));
                if (!usedAIIdsByTeam[targetTeam]) usedAIIdsByTeam[targetTeam] = new Set();
                usedAIIdsByTeam[targetTeam].add(aiP.id);

                proposals.push({
                    id: U.uid('tr'),
                    fromTeam: targetTeam,
                    give: givePlayers[0],
                    givePlayers,
                    receive: aiP,
                    giveDepth: givePlayers.map(p => ({ playerId: p.id, position: p.position, ...getPositionDepth(myTeam, p.position) })),
                    receiveDepth: { position: aiP.position, ...getPositionDepth(myTeam, aiP.position) },
                    giveVal,
                    receiveVal: calculateTradeValue(aiP),
                    bundleDiscount: isTwoForOne ? 20 : 0,
                    quarter: qNum,
                    status: 'PENDING'
                });
            }
            S.tradeProposalsMap[myTeam] = proposals;
        });
    }

    function processTradeAccept(teamName, tradeId) {
        if (!S.isHost) return;
        const list = S.tradeProposalsMap[teamName] || [];
        const tr = list.find(x => x.id === tradeId && x.status === 'PENDING');
        if (!tr) return;

        const rMy = S.allTeamRosters[teamName] || [];
        const rAI = S.allTeamRosters[tr.fromTeam] || [];
        const givePlayers = Array.isArray(tr.givePlayers) && tr.givePlayers.length ? tr.givePlayers : [tr.give];
        const myIndexes = givePlayers.map(given => rMy.findIndex(p => p.id === given.id));
        const iAI = rAI.findIndex(p => p.id === tr.receive.id);
        if (myIndexes.some(index => index === -1) || iAI === -1) {
            tr.status = 'INVALID';
            if (root.BGM.Net) root.BGM.Net.broadcastGameState();
            return;
        }

        const pOuts = givePlayers.map(given => {
            const index = rMy.findIndex(player => player.id === given.id);
            return rMy.splice(index, 1)[0];
        });
        const [pIn] = rAI.splice(iAI, 1);
        pOuts.forEach(pOut => recordTeamChange(pOut, tr.fromTeam, S.currentYear));
        recordTeamChange(pIn, teamName, S.currentYear);
        recordPlayerMovement(teamName, tr.fromTeam, pOuts, [pIn]);
        pOuts.forEach(pOut => { pOut.tier = 1; rAI.push(pOut); });
        pIn.tier = 1;
        rMy.push(pIn);
        tr.status = 'ACCEPTED';

        maintainAITeamRosterSize(teamName);
        maintainAITeamRosterSize(tr.fromTeam);
        autoAssignFirstTierForTeam(teamName);
        autoAssignFirstTierForTeam(tr.fromTeam);
        logMsg(`🤝 <b>[트레이드 성사]</b> ${teamName} <b>${pOuts.map(p => p.name).join(', ')}</b> ↔ ${tr.fromTeam} <b>${pIn.name}</b>`);
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function processTradeDecline(teamName, tradeId) {
        if (!S.isHost) return;
        const tr = (S.tradeProposalsMap[teamName] || []).find(x => x.id === tradeId);
        if (tr) tr.status = 'DECLINED';
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function generateTradeBlockOffers(playerId) {
        const myRoster = getMyRoster();
        const myP = myRoster.find(p => p.id === playerId);
        if (!myP || !isTradeable(myP)) return [];

        const myVal = calculateTradeValue(myP);
        const humanTeams = new Set(S.playersInRoom.length > 0 ? S.playersInRoom.map(p => p.teamName) : [S.myTeamName]);
        const offers = [];
        // Exclude ALL human player teams so player-owned players never appear as options!
        C.KBO_TEAMS.filter(t => !humanTeams.has(t)).forEach(team => {
            const aiPool = (S.allTeamRosters[team] || []).filter(isTradeable);
            if (aiPool.length === 0) return;

            const ranked = aiPool
                .map(p => ({ p, v: calculateTradeValue(p) }))
                .sort((a, b) => Math.abs(a.v - myVal * 0.96) - Math.abs(b.v - myVal * 0.96));

            if (ranked.length === 0) return;
            const picked = [ranked[0].p];
            let sumV = ranked[0].v;
            if (sumV < myVal * 0.80 && ranked.length > 1) {
                picked.push(ranked[1].p);
                sumV += ranked[1].v;
            }
            offers.push({
                team,
                players: picked,
                totalValue: sumV,
                fairness: Math.round((sumV / Math.max(1, myVal)) * 100)
            });
        });

        offers.sort((a, b) => Math.abs(100 - a.fairness) - Math.abs(100 - b.fairness));
        return offers;
    }

    function applyDirectTrade(teamName, myPlayerId, targetTeam, offeredPlayerIds) {
        if (!S.isHost) return;
        if (S.directTradeUsedMap[teamName]) return;

        const rMy = S.allTeamRosters[teamName] || [];
        const rAI = S.allTeamRosters[targetTeam] || [];
        const iMy = rMy.findIndex(p => p.id === myPlayerId);
        if (iMy === -1) return;

        const incoming = [];
        for (const id of offeredPlayerIds) {
            const idx = rAI.findIndex(p => p.id === id);
            if (idx === -1) return;
            incoming.push(rAI[idx]);
        }

        const [pOut] = rMy.splice(iMy, 1);
        recordTeamChange(pOut, targetTeam, S.currentYear);
        rAI.push(pOut);

        incoming.forEach(pIn => {
            const idx = rAI.findIndex(x => x.id === pIn.id);
            if (idx !== -1) rAI.splice(idx, 1);
            recordTeamChange(pIn, teamName, S.currentYear);
            pIn.tier = 1;
            rMy.push(pIn);
        });
        recordPlayerMovement(teamName, targetTeam, [pOut], incoming);

        S.directTradeUsedMap[teamName] = true;
        maintainAITeamRosterSize(teamName);
        maintainAITeamRosterSize(targetTeam);
        autoAssignFirstTierForTeam(teamName);
        autoAssignFirstTierForTeam(targetTeam);
        logMsg(`🔄 <b>[블록 트레이드 체결]</b> ${teamName} <b>${pOut.name}</b> ↔ ${targetTeam} <b>${incoming.map(x => x.name).join(', ')}</b>`);
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    // ─── Market (Foreign & FA) ──────────────────────────────────
    function marketHumanOrder() {
        const humans = new Set(S.playersInRoom.map(p => p.teamName));
        const list = (S.foreignDraftOrder || []).filter(t => humans.has(t));
        return list.length > 0 ? list : [S.myTeamName];
    }

    function getMarketTurnTeam(type) {
        // FA 1·2차는 팀별 순번제입니다. 두 라운드가 끝나면 플레이어 자유 영입만 허용합니다.
        if (type === 'fa' && S.phase === 'OFFSEASON' && (Number(S.faMarketRound) || 0) <= 0) return null;
        const queue = type === 'fa' ? S.faTurnQueue : S.foreignTurnQueue;
        const maxSign = type === 'fa' ? 3 : FOREIGN_SLOT_LIMIT;
        if (!Array.isArray(queue) || queue.length === 0) {
            if (type === 'fa') {
                if ((Number(S.faMarketRound) || 0) > 0) buildFaTurnQueue();
                else return null;
            } else buildForeignTurnQueue();
        }
        const activeQ = type === 'fa' ? S.faTurnQueue : S.foreignTurnQueue;
        const passed = S.marketPassedMap[type] || {};
        const start = S.marketTurnIdx[type] || 0;
        for (let i = start; i < activeQ.length; i++) {
            const t = activeQ[i];
            const signed = type === 'fa' ? (S.faSignedCountMap[t] || 0) : (S.foreignSignedCountMap[t] || 0);
            if (!passed[t] && signed < maxSign) return t;
        }
        if (type === 'fa' && start >= activeQ.length && (Number(S.faMarketRound) || 0) === 1 && startSecondFaMarketRound()) {
            return getMarketTurnTeam('fa');
        }
        return null;
    }

    function advanceMarketTurn(type) {
        S.marketTurnIdx[type] = (S.marketTurnIdx[type] || 0) + 1;
    }

    function runAIFaMarketTurns() {
        if (!S.isHost || S._processingAiFaMarket) return;
        normalizeFAMarketPool();
        S._processingAiFaMarket = true;
        try {
            let guard = 0;
            while (guard++ < C.KBO_TEAMS.length * 2) {
                const team = getMarketTurnTeam('fa');
                if (!team || !isAIControlledTeam(team)) break;
                const roster = S.allTeamRosters[team] || [];
                const canSign = (S.faSignedCountMap[team] || 0) < 2 && roster.length < 45;
                const candidates = (S.marketPool.fa || []).filter(p =>
                    isFAEligible(p) && canAffordContract(team, 0, p.salary)
                ).sort((a, b) => (U.getEffectiveRating(b) + (Number(b.current) || 0) * 0.25) - (U.getEffectiveRating(a) + (Number(a.current) || 0) * 0.25));
                const player = canSign ? candidates[0] : null;
                if (player) {
                    const pool = S.marketPool.fa;
                    S.marketPool.fa = pool.filter(p => p.id !== player.id);
                    player.isFA = true;
                    const previousTeam = player.currentTeam || player.teamHistory?.[player.teamHistory.length - 1]?.team || player.originTeam;
                    player.faType = previousTeam === team ? 'internalFA' : 'externalFA';
                    player.isInternalFA = player.faType === 'internalFA';
                    player.contractYears = player.age >= 33 ? 2 : U.randInt(2, 4);
                    player.isRookieContract = false;
                    player.rookieContractLength = 0;
                    player.rookieSeasonsCompleted = 0;
                    player.isReleased = false;
                    player.faDemandAdjusted = false;
                    player.tier = 1;
                    recordTeamChange(player, team, S.currentYear);
                    roster.push(player);
                    S.faSignedCountMap[team] = (S.faSignedCountMap[team] || 0) + 1;
                    autoAssignFirstTierForTeam(team);
                } else {
                    S.marketPassedMap.fa[team] = true;
                }
                advanceMarketTurn('fa');
            }
        } finally {
            S._processingAiFaMarket = false;
        }
    }

    function processMarketSign(teamName, marketType, playerId, offeredYears, offeredSalary) {
        if (!S.isHost) return;
        if (marketType === 'fa') normalizeFAMarketPool();
        const currentTurn = getMarketTurnTeam(marketType);
        // 마지막 라운드 완료 후 AI를 제외한 플레이어 구단은 남은 FA를 계속 영입할 수 있습니다.
        const freeHumanFaWindow = marketType === 'fa' && !isAIControlledTeam(teamName) &&
            (S.phase !== 'FA_MARKET' || ((Number(S.faMarketRound) || 0) >= 2 && !currentTurn));
        if (teamName !== currentTurn && !freeHumanFaWindow) return;
        if (root.BGM.UI && root.BGM.UI.playChimeSound) root.BGM.UI.playChimeSound();
        const pool = S.marketPool[marketType] || [];
        const idx = pool.findIndex(p => p.id === playerId);
        if (idx === -1) return;

        const roster = S.allTeamRosters[teamName] || [];
        const p = pool[idx];
        if (marketType === 'fa' && !isFAEligible(p)) {
            pool.splice(idx, 1);
            if (root.BGM.Net) root.BGM.Net.broadcastGameState();
            return;
        }

        if (marketType === 'foreign') {
            if (roster.filter(x => x.isForeign).length >= FOREIGN_SLOT_LIMIT) return;
            S.foreignSignedCountMap[teamName] = (S.foreignSignedCountMap[teamName] || 0) + 1;
            p.contractYears = 1;
            p.retentionTeam = '';
            p.retentionYears = 0;
            p.foreignMarketYears = 0;
        } else {
            if (!freeHumanFaWindow && (S.faSignedCountMap[teamName] || 0) >= 3) return;
            const offers = getFaContractOptions(p);
            const selected = offers.find(option => option.years === Number(offeredYears) && option.salary === Number(offeredSalary)) || offers[1];
            if (!canAffordContract(teamName, 0, selected.salary)) {
                logMsg(`샐러리캡 한도 초과: ${teamName} ${p.name} 계약 불가`);
                if (root.BGM.Net) root.BGM.Net.broadcastGameState();
                return;
            }
            if (!freeHumanFaWindow) S.faSignedCountMap[teamName] = (S.faSignedCountMap[teamName] || 0) + 1;
            p.isFA = true;
            const previousTeam = p.currentTeam || p.teamHistory?.[p.teamHistory.length - 1]?.team || p.originTeam;
            p.faType = previousTeam === teamName ? 'internalFA' : 'externalFA';
            p.isInternalFA = p.faType === 'internalFA';
            p.salary = selected.salary;
            if (!p.isReleased || (Number(p.contractYears) || 0) <= 0) p.contractYears = selected.years;
            p.isRookieContract = false;
            p.rookieContractLength = 0;
            p.rookieSeasonsCompleted = 0;
            p.isReleased = false;
            p.faDemandAdjusted = false;
        }

        if (marketType === 'fa') S.marketPool.fa = pool.filter(player => player.id !== p.id);
        else pool.splice(idx, 1);
        p.tier = 1;
        recordTeamChange(p, teamName, S.currentYear);
        if (!roster.some(player => player.id === p.id)) roster.push(p);
        autoAssignFirstTierForTeam(teamName);
        recordPlayerMovement(marketType === 'fa' ? 'FA 시장' : '용병 시장', teamName, [], [p]);
        if (!freeHumanFaWindow) advanceMarketTurn(marketType);
        if (marketType === 'fa' && S.phase === 'FA_MARKET') runAIFaMarketTurns();
        logMsg(`✍️ <b>[${marketType === 'foreign' ? '용병' : 'FA'} 영입]</b> ${teamName} → <b>${p.name}</b> (${p.position}, ${p.salary}억)`);
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function processMarketPass(teamName, marketType) {
        if (!S.isHost) return;
        if (teamName !== getMarketTurnTeam(marketType)) return;
        if (!S.marketPassedMap[marketType]) S.marketPassedMap[marketType] = {};
        S.marketPassedMap[marketType][teamName] = true;
        advanceMarketTurn(marketType);
        if (marketType === 'fa') runAIFaMarketTurns();
        logMsg(`✋ <b>[${marketType === 'foreign' ? '용병' : 'FA'} 포기]</b> ${teamName} 영입 패스`);
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function maybeStartOffseasonFaMarket() {
        if (S.phase !== 'OFFSEASON' || S.offseasonStage !== 'POSTING' || (Number(S.faMarketRound) || 0) > 0) return;
        const humanTeams = new Set((S.playersInRoom || []).map(player => player.teamName).filter(team => C.KBO_TEAMS.includes(team)));
        humanTeams.add(S.myTeamName);
        const postingPending = [...humanTeams].some(team => (S.postingCandidatesMap[team] || []).length > 0);
        if (postingPending) return;
        buildFaTurnQueue();
        S.phase = 'FA_MARKET';
        runAIFaMarketTurns();
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function advanceOffseasonStage() {
        if (!S.isHost || S.phase !== 'OFFSEASON') return false;
        const humans = new Set((S.playersInRoom || []).map(player => player.teamName).filter(team => C.KBO_TEAMS.includes(team)));
        humans.add(S.myTeamName);
        if (S.offseasonStage === 'DRAFT') {
            if (S.draftPool.length > 0) { logMsg('40명 신인 드래프트를 모두 마친 뒤 다음 단계로 갈 수 있습니다.'); return false; }
            S.offseasonStage = 'RESIGN';
            logMsg('📝 <b>[오프시즌 다음 단계]</b> 만료 선수 재계약을 진행합니다.');
        } else if (S.offseasonStage === 'RESIGN') {
            if ([...humans].some(team => (S.resignCandidatesMap[team] || []).some(c => !c.decided))) { logMsg('만료 선수 재계약 또는 방출 결정을 먼저 마쳐 주세요.'); return false; }
            S.offseasonStage = 'POSTING';
            logMsg('✈️ <b>[오프시즌 다음 단계]</b> MLB 포스팅 결정을 진행합니다.');
            maybeStartOffseasonFaMarket();
        } else if (S.offseasonStage === 'POSTING') {
            if ([...humans].some(team => (S.postingCandidatesMap[team] || []).length > 0)) { logMsg('MLB 포스팅 요청을 승인하거나 거절해 주세요.'); return false; }
            maybeStartOffseasonFaMarket();
        }
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
        return true;
    }

    function advanceOffseasonToFa() {
        // 화면 버튼은 기존 자동 집계를 다시 확인하고, 남은 항목이 있으면 이유를 로그에 남깁니다.
        return advanceOffseasonStage();
    }

    function releasePlayer(teamName, playerId) {
        if (!S.isHost || teamName !== S.myTeamName || !['OFFSEASON', 'FA_MARKET'].includes(S.phase)) return;
        const roster = S.allTeamRosters[teamName] || [];
        const idx = roster.findIndex(p => p.id === playerId);
        if (idx < 0 || roster[idx].isForeign || roster[idx].isFA || !roster[idx].isRookieContract || !(Number(roster[idx].contractYears) > 0 && Number(roster[idx].contractYears) <= 7)) return;
        const p = roster.splice(idx, 1)[0];
        p.isReleased = true;
        p.faDemandAdjusted = true;
        p.isFA = isFAEligible(p);
        if (p.isFA) { p.faType = 'externalFA'; p.isInternalFA = false; }
        p.faMarketYears = 1;
        p.marketEnteredYear = S.phase === 'OFFSEASON' ? S.currentYear + 1 : S.currentYear;
        p.salary = Math.max(1, Math.round((Number(p.salary) || 1) * 0.8 * 2) / 2);
        const enteredFA = p.isFA && addFAToMarket(p);
        if (enteredFA) {
            maybePostFaPlayerToMlb(teamName, p);
            recordPlayerMovement(teamName, 'FA 시장', [p], []);
            logMsg(`👋 <b>[선수 방출]</b> ${teamName} ${p.name} → FA 시장 (${p.salary}억 요구)`);
        } else {
            logMsg(`👋 <b>[선수 방출]</b> ${teamName} ${p.name} (FA 최저 기준 C- 미달)`);
        }
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
        return true;
    }

    // ─── Offseason: Posting / Re-signing / Draft ────────────────
    function prepareOffseason() {
        if (!S.isHost) return;
        S.faMarketRound = 0;
        S.faTurnQueue = [];
        S.marketTurnIdx.fa = 0;
        C.KBO_TEAMS.forEach(autoAssignFirstTierForTeam);
        updateSeasonEndForm([
            ...C.KBO_TEAMS.flatMap(team => S.allTeamRosters[team] || []),
            ...Object.values(S.postedPlayersMap || {}).flat(),
            ...(S.marketPool.fa || []), ...(S.marketPool.foreign || [])
        ]);
        if (root.BGM.UI && root.BGM.UI.playChimeSound) root.BGM.UI.playChimeSound();

        S.resignCandidatesMap = {};
        ensureOverseasKoreans();
        const minorLeagueReturnsAll = [];
        const unaffiliated = S.postedPlayersMap['무소속'] || [];
        const unaffiliatedStaying = [];
        unaffiliated.forEach(p => {
            p.age = (Number(p.age) || 24) + 1;
            p.lastAgeUpdateYear = S.currentYear + 1;
            p.mlbAbroadYears = (Number(p.mlbAbroadYears) || 0) + 1;
            if (p.current < p.potential && Math.random() < 0.55) p.current = Math.min(p.potential, p.current + 1);
            const startingAbility = Number.isFinite(Number(p.mlbStartCurrent)) ? Number(p.mlbStartCurrent) : Number(p.current) || 1;
            const slowGrowthReturn = p.mlbAbroadYears >= 2 && Number(p.current) < startingAbility + 1;
            if ((p.mlbAbroadYears >= 3 && p.current < 11) || slowGrowthReturn) {
                closeOverseasStint(p, S.currentYear);
                const oldClub = p.mlbClub || '마이너리그';
                p.mlbClub = '';
                p.isMLBMinor = false; p.isMLBReturn = false; p.tier = 2; p.salary = 1; p.contractYears = 7;
                p.isRookieContract = true; p.rookieContractLength = 7; p.rookieSeasonsCompleted = 0;
                minorLeagueReturnsAll.push(p);
                recordPlayerMovement(oldClub, '신인 드래프트', [p], []);
                logMsg(`🧢 <b>[무소속 마이너 귀국]</b> ${p.name} → 신인 드래프트 합류${slowGrowthReturn ? ' (성장 정체로 조기 복귀)' : ''}`);
            } else {
                p.postedMLBYears = Math.max(1, (Number(p.postedMLBYears) || 1) - 1);
                unaffiliatedStaying.push(p);
            }
        });
        S.postedPlayersMap['무소속'] = unaffiliatedStaying;

        C.KBO_TEAMS.forEach(team => {
            const roster = S.allTeamRosters[team] || [];
            const postedPlayers = S.postedPlayersMap[team] || [];
            const returningPlayers = [];
            const returningFaPlayers = [];
            const minorLeagueReturns = [];
            postedPlayers.forEach(p => {
                p.age = (Number(p.age) || 24) + 1;
                p.lastAgeUpdateYear = S.currentYear + 1;
                if (p.isMLBMinor) {
                    p.mlbAbroadYears = (Number(p.mlbAbroadYears) || 0) + 1;
                    if (p.current < p.potential && Math.random() < 0.55) p.current = Math.min(p.potential, p.current + 1);
                    p.postedMLBYears = Math.max(0, (Number(p.postedMLBYears) || 1) - 1);
                    if (p.mlbAbroadYears >= 3 && p.current < 11) minorLeagueReturns.push(p);
                    else if (p.postedMLBYears <= 0) p.postedMLBYears = 1;
                } else {
                    p.postedMLBYears = Math.max(0, (Number(p.postedMLBYears) || 1) - 1);
                    if (p.postedMLBYears <= 0) (p.returnPath === 'FA' ? returningFaPlayers : returningPlayers).push(p);
                }
            });
            const returningIds = new Set([...returningPlayers, ...returningFaPlayers, ...minorLeagueReturns].map(p => p.id));
            if (returningIds.size > 0) {
                S.postedPlayersMap[team] = postedPlayers.filter(p => !returningIds.has(p.id));
                returningPlayers.forEach(p => {
                    p.isMLBReturn = true;
                    closeOverseasStint(p, S.currentYear);
                    p.mlbClub = '';
                    p.isFA = false;
                    const oldSalary = Number(p.salary) || estimateSalary(p.current, false);
                    p.salary = Math.max(0.5, Math.round(oldSalary * 0.8 * 2) / 2);
                    p.contractYears = 3;
                    p.isRookieContract = false;
                    p.tier = 1;
                    roster.push(p);
                    recordPlayerMovement('MLB', team, [p], []);
                });
                logMsg(`✈️ <b>[MLB 복귀]</b> ${team} ${returningPlayers.map(p => `${p.name} (3년 · 할인 연봉 ${p.salary}억)`).join(', ')}`);
            }
            returningFaPlayers.forEach(p => {
                p.isMLBReturn = true; p.isFA = true; p.hasMLBBadge = false; p.postedMLBYears = 0;
                p.faType = 'externalFA'; p.isInternalFA = false;
                p.contractYears = 0; p.marketEnteredYear = S.currentYear + 1; p.faMarketYears = 1;
                closeOverseasStint(p, S.currentYear);
                p.mlbClub = '';
                if (!isFAEligible(p, S.currentYear + 1)) {
                    p.isFA = false;
                    p.faType = 'annual'; p.isInternalFA = false;
                    logMsg(`📝 <b>[MLB 복귀]</b> ${p.name}은 FA 최저 기준(C-) 미달로 시장에 등록되지 않았습니다.`);
                    return;
                }
                if (!addFAToMarket(p)) return;
                recordPlayerMovement('MLB', 'FA 시장', [p], []);
                logMsg(`📝 <b>[MLB FA 복귀]</b> ${p.name} → FA 시장`);
            });
            if (minorLeagueReturns.length) {
                minorLeagueReturnsAll.push(...minorLeagueReturns);
                S.postedPlayersMap[team] = (S.postedPlayersMap[team] || []).filter(p => !minorLeagueReturns.some(r => r.id === p.id));
                minorLeagueReturns.forEach(p => { const oldClub = p.mlbClub || '마이너리그'; closeOverseasStint(p, S.currentYear); p.mlbClub = ''; p.isMLBMinor = false; p.isMLBReturn = false; p.tier = 2; p.salary = 1; p.contractYears = 7; p.isRookieContract = true; p.rookieContractLength = 7; p.rookieSeasonsCompleted = 0; recordPlayerMovement(oldClub, '신인 드래프트', [p], []); });
                logMsg(`🧢 <b>[마이너리그 귀국]</b> ${team} ${minorLeagueReturns.map(p => p.name).join(', ')} → 신인 드래프트 합류`);
            }
            const posting = S.postingCandidatesMap[team] || [];
            const expiring = [];
            const retirements = [];

            roster.forEach(p => {
                if (!returningIds.has(p.id)) {
                    p.age += 1;
                    p.lastAgeUpdateYear = S.currentYear + 1;
                    p.teamTenure = (p.teamTenure || 1) + 1;
                    if (p.teamTenure >= RULES.HOMEGROWN.minimumTeamTenure && !p.homegrownTeamName) p.homegrownTeamName = team;
                }
                const lastAffiliation = (p.teamHistory || []).at(-1);
                if (lastAffiliation && lastAffiliation.team === team) {
                    lastAffiliation.endYear = S.currentYear;
                    lastAffiliation.endQuarter = 3;
                }
                if (p.isRookieContract && !(Number(p.rookieContractLength) > 0)) {
                    p.rookieContractLength = Math.max(0, (Number(p.contractYears) || 0) + (Number(p.rookieSeasonsCompleted) || 0));
                }
                if (!returningIds.has(p.id)) p.contractYears = Math.max(0, (Number(p.contractYears) || 1) - 1);
                if (p.isRookieContract && p.contractYears > 0) {
                    p.rookieSeasonsCompleted = (Number(p.rookieSeasonsCompleted) || 0) + 1;
                    const isSevenYearDeal = Number(p.rookieContractLength) === 7;
                    if (p.rookieSeasonsCompleted >= (isSevenYearDeal ? 1 : 2)) {
                        const rookieRules = root.BGM.Economy.RULES.ROOKIE_SALARY;
                        const rate = isSevenYearDeal
                            ? Math.min(rookieRules.SEVEN_YEAR_MAX_RATE,
                                rookieRules.SEVEN_YEAR_START_RATE + Math.max(0, p.rookieSeasonsCompleted - 2) * rookieRules.SEVEN_YEAR_YEARLY_STEP)
                            : Math.min(rookieRules.MAX_MARKET_SALARY_RATE,
                                rookieRules.FIRST_RAISE_RATE + Math.max(0, p.rookieSeasonsCompleted - 2) * rookieRules.YEARLY_RATE_STEP);
                        if (isSevenYearDeal) {
                            // 7년 계약은 일반 시장가의 60~70% 범위에서 능력치·폼과 WAR 변화를 반영합니다.
                            const ratingBase = estimateSalaryAtRating((Number(p.current) || 1) + (Number(p.form) || 0));
                            const seasonWar = Number.isFinite(Number(p.warSeasonRaw)) ? Number(p.warSeasonRaw) : Number(p.warSeason) || 0;
                            const previousWar = Number.isFinite(Number(p.lastSalaryArbitrationWar))
                                ? Number(p.lastSalaryArbitrationWar) : seasonWar;
                            const warChangeRate = U.clamp(
                                (seasonWar - previousWar) * rookieRules.WAR_ADJUSTMENT_PER_POINT,
                                -rookieRules.MAX_WAR_ADJUSTMENT,
                                rookieRules.MAX_WAR_ADJUSTMENT
                            );
                            const adjustedRate = U.clamp(rate + warChangeRate, 0.40, rookieRules.SEVEN_YEAR_MAX_RATE);
                            p.salary = Math.max(1, Math.round(ratingBase * adjustedRate * 2) / 2);
                            p.lastSalaryArbitrationWar = U.round1(seasonWar);
                        } else {
                            const marketSalary = estimateSalary(p.current, false);
                            const targetSalary = Math.max(1, Math.round(marketSalary * rate * 2) / 2);
                            p.salary = Math.max(Number(p.salary) || 1, targetSalary);
                        }
                    }
                }

                if (!p.isForeign && p.age >= 35 && p.contractYears <= 0) {
                    const currentWeakness = U.clamp((10 - p.current) / 9, 0, 1);
                    const potentialWeakness = U.clamp((11 - p.potential) / 10, 0, 1);
                    const abilityWeakness = currentWeakness * 0.65 + potentialWeakness * 0.35;
                    const ageFactor = Math.min(0.95, 0.08 + (p.age - 35) * 0.11);
                    const retirementChance = ageFactor * (0.15 + abilityWeakness * 0.85);
                    if (Math.random() < retirementChance) {
                        retirements.push(p);
                        return;
                    }
                }

                // Foreign players are released at season end WITH retention rights (보류권)
                if (p.isForeign) {
                    p.contractYears = 0;
                    p.retentionTeam = team;
                    p.retentionYears = 1;
                    p.foreignMarketYears = 0;
                    const sal = estimateSalary(p.current, true);
                    const options = [{ label: `보류권 재계약 (1년 ${sal}억)`, years: 1, salary: sal }];
                    expiring.push({ playerId: p.id, name: p.name, position: p.position, age: p.age, current: p.current, potential: p.potential, expLevel: p.expLevel, salary: p.salary, isStar: !!(p.isLegend || p.isStarAwakened), isHomegrown: isHomegrownForTeam(p, team), isMLBReturn: !!p.isMLBReturn, isForeign: true, options, decided: false });
                    return;
                }

                if (p.contractYears <= 0) {
                    const options = getNegotiationOptions(p, team);
                    expiring.push({ playerId: p.id, name: p.name, position: p.position, age: p.age, current: p.current, potential: p.potential, expLevel: p.expLevel, salary: p.salary, isStar: !!(p.isLegend || p.isStarAwakened), isHomegrown: isHomegrownForTeam(p, team), isMLBReturn: !!p.isMLBReturn, isRookieContract: !!p.isRookieContract, positionDepth: getPositionDepth(team, p.position), options, decided: false });
                }
            });

            if (retirements.length > 0) {
                retirements.forEach(p => {
                    const index = roster.findIndex(player => player.id === p.id);
                    if (index >= 0) roster.splice(index, 1);
                });
                logMsg(`👋 <b>[은퇴]</b> ${team} ${retirements.map(p => p.name).join(', ')} (나이와 능력치에 따른 은퇴 판정)`);
            }

            S.postingCandidatesMap[team] = posting;
            S.resignCandidatesMap[team] = expiring;

            // AI teams auto-resign key players
            const isHuman = team === S.myTeamName || S.playersInRoom.some(h => h.teamName === team);
            if (!isHuman) {
                const foreignRetentionIds = new Set(roster.filter(p => p.isForeign)
                    .sort((a, b) => getAIForeignPlayerRating(b) - getAIForeignPlayerRating(a))
                    .slice(0, FOREIGN_SLOT_LIMIT).map(p => p.id));
                expiring.forEach(cand => {
                    const p = roster.find(x => x.id === cand.playerId);
                    if (p && p.isForeign) {
                        const salary = Number(cand.options[0]?.salary) || estimateSalary(p.current, true);
                        if (foreignRetentionIds.has(p.id) && getAIForeignPlayerRating(p) >= 7 && canAffordContract(team, p.salary, salary)) {
                            p.salary = salary;
                            p.contractYears = 1;
                            p.retentionTeam = '';
                            p.retentionYears = 0;
                        } else {
                            p.contractYears = 0;
                            p.retentionTeam = team;
                            p.retentionYears = 1;
                            p.foreignMarketYears = 0;
                            p.foreignRejectedUntilYear = S.currentYear + 1;
                            if (!Array.isArray(S.marketPool.foreign)) S.marketPool.foreign = [];
                            if (!S.marketPool.foreign.some(player => player.id === p.id)) S.marketPool.foreign.push(p);
                        }
                        cand.decided = true;
                        return;
                    }
                    const aiOption = p ? [...cand.options].reverse().find(opt => canAffordContract(team, p.salary, opt.salary)) : null;
                    if (p && (p.current >= 6 || U.getEffectiveRating(p) >= 7.5) && aiOption) {
                        p.salary = aiOption.salary;
                        p.contractYears = aiOption.years;
                        if (p.isFA) { p.faType = 'internalFA'; p.isInternalFA = true; }
                        p.isRookieContract = false;
                        p.rookieContractLength = 0;
                        p.rookieSeasonsCompleted = 0;
                        p.isReleased = false;
                        p.faDemandAdjusted = false;
                        cand.decided = true;
                    } else if (p) {
                        const rosterIndex = roster.findIndex(player => player.id === p.id);
                        if (rosterIndex >= 0) roster.splice(rosterIndex, 1);
                        p.isFA = isFAEligible(p);
                        if (p.isFA) { p.faType = 'externalFA'; p.isInternalFA = false; }
                        p.faMarketYears = 1;
                        p.marketEnteredYear = S.currentYear + 1;
                        p.isReleased = true;
                        p.salary = Math.max(1, Math.round((Number(p.salary) || 1) * 0.8 * 2) / 2);
                        cand.decided = true;
                        if (isFAEligible(p) && addFAToMarket(p)) {
                            applyFADemandPremium(p);
                            recordPlayerMovement(team, 'FA 시장', [p], []);
                            maybePostFaPlayerToMlb(team, p);
                        }
                        logMsg(isFAEligible(p)
                            ? `🤖 <b>[AI 재계약 포기]</b> ${team} ${p.name} → FA 시장`
                            : `🤖 <b>[AI 재계약 포기]</b> ${team} ${p.name} (FA 최저 기준 C- 미달)`);
                    }
                });
            }
        });

        // League-wide draft: 40 prospects, four rounds for ten clubs.
        S.draftPool = [];
        const legacy = getTeamLegacyBonuses(S.myTeamName);
        const aiTeams = C.KBO_TEAMS.filter(team => !S.playersInRoom.some(player => player.teamName === team));
        const returningProspects = minorLeagueReturnsAll;
        const generatedProspectCount = Math.max(0, C.KBO_TEAMS.length * 4 - returningProspects.length);
        const guaranteedBPlusIdx = generatedProspectCount > 0 ? U.randInt(0, generatedProspectCount - 1) : -1;
        for (let i = 0; i < generatedProspectCount; i++) {
            const isLeg = Math.random() < Math.min(0.01, legacy.legendBonusChance * 0.25);
            const pos = U.pickRandom(C.POSITIONS);
            const legObj = isLeg ? U.pickRandom(C.LEGEND_NAMES) : null;
            const age = U.randInt(19, 22);
            const curr = (isLeg ? U.randInt(4, 6) : U.randInt(1, 3)) + (Math.random() < Math.max(0, age - 19) * 0.15 ? U.randInt(1, 2) : 0);
            const pot = i === guaranteedBPlusIdx ? 10 : (isLeg ? U.randInt(11, 13) : (i < 4 ? 8 : U.randInt(6, 8)));
            const p = createPlayer(legObj ? legObj.pos : pos, age, curr, pot, false, false, isLeg, legObj ? legObj.name : '', '');
            p.salary = 1;
            p.contractYears = 7;
            p.isRookieContract = true;
            p.rookieContractLength = 7;
            p.rookieSeasonsCompleted = 0;
            attachScoutingRange(p);
            S.draftPool.push(p);
        }
        returningProspects.forEach(p => { delete p.returnedToDraft; attachScoutingRange(p); S.draftPool.push(p); });
        S.draftPool.forEach(p => { p.potential = Math.max(6, Number(p.potential) || 6); });
        if (S.draftPool.length > 0 && !S.draftPool.some(p => Number(p.potential) === 10)) {
            const bPlusProspect = S.draftPool.filter(p => Number(p.potential) < 10).sort((a, b) => b.potential - a.potential)[0];
            if (bPlusProspect) {
                bPlusProspect.potential = 10;
                attachScoutingRange(bPlusProspect);
            } else {
                const p = createPlayer(U.pickRandom(C.POSITIONS), U.randInt(19, 22), 2, 10, false, false, false, '', '');
                p.salary = 1; p.contractYears = 7; p.isRookieContract = true; p.rookieContractLength = 7; p.rookieSeasonsCompleted = 0;
                attachScoutingRange(p);
                S.draftPool.push(p);
            }
        }

        // 1–2 Korean high-school signings go straight to the minor-league list each year.
        const minorCount = U.randInt(1, 2);
        for (let i = 0; i < minorCount; i++) {
            const origin = '';
            const p = createPlayer(U.pickRandom(C.POSITIONS), U.randInt(18, 19), U.randInt(8, 9), U.randInt(9, 11), false, false, false, '', origin);
            p.isMLBMinor = true; p.noPostingReward = true; p.mlbClub = U.pickRandom(C.MLB_CLUBS);
            p.originTeam = ''; p.returnPath = 'DRAFT';
            p.postedMLBYears = 3; p.mlbAbroadYears = 0; p.salary = 0; p.contractYears = 0; p.teamHistory = [];
            p.mlbStartCurrent = p.current; recordOverseasStint(p, p.mlbClub, S.currentYear);
            (S.postedPlayersMap['무소속'] || (S.postedPlayersMap['무소속'] = [])).push(p);
            recordPlayerMovement('고교 직행', '무소속 · 마이너리그', [], [p]);
        }
        aiTeams.forEach(team => maintainAITeamRosterSize(team, 35, 45));

        S.phase = 'OFFSEASON';
        S.offseasonStage = 'DRAFT';
        logMsg(`<b>[${S.currentYear} 오프시즌 진입]</b> 선수 나이 +1세, 계약 -1년 처리 및 재계약/드래프트 풀 생성 완료!`);
        processCpuDraftPicks();
        alertPip('오프시즌 진입 — 재계약 및 드래프트 진행');
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function processPostingDecision(teamName, playerId, accept) {
        if (!S.isHost) return;
        if (S.phase !== 'OFFSEASON' || S.offseasonStage !== 'POSTING' || (Number(S.faMarketRound) || 0) > 0) return;
        const cands = S.postingCandidatesMap[teamName] || [];
        const idx = cands.findIndex(x => x.id === playerId);
        if (idx === -1) return;
        cands.splice(idx, 1);

        const roster = S.allTeamRosters[teamName] || [];
        const pIdx = roster.findIndex(x => x.id === playerId);
        if (pIdx === -1) return;
        if (roster[pIdx].isInternalFA) {
            maybeStartOffseasonFaMarket();
            if (root.BGM.Net) root.BGM.Net.broadcastGameState();
            return;
        }

        if (accept) {
            const [p] = roster.splice(pIdx, 1);
            p.hasMLBBadge = true;
            p.mlbClub = U.pickRandom(C.MLB_CLUBS);
            p.postedMLBYears = U.randInt(2, 4);
            p.mlbAbroadYears = 0; p.mlbStartCurrent = Number(p.current) || 1;
            recordOverseasStint(p, p.mlbClub, S.currentYear);
            p.returnPath = 'POSTING';
            recordPlayerMovement(teamName, p.mlbClub, [p], []);
            if (!p.noPostingReward) grantPlayerExp(p, 180);
            if (!Array.isArray(S.postedPlayersMap[teamName])) S.postedPlayersMap[teamName] = [];
            S.postedPlayersMap[teamName].push(p);
            if (!p.noPostingReward) {
                if (!S.teamHallOfFameMap[teamName]) S.teamHallOfFameMap[teamName] = { retiredNumbers: [], hallOfFame: [], mlbAlumni: [] };
                S.teamHallOfFameMap[teamName].mlbAlumni.push({ id: p.id, name: p.name, position: p.position, club: p.mlbClub, year: S.currentYear });
            }
            if (root.BGM.UI && root.BGM.UI.playChimeSound) root.BGM.UI.playChimeSound();
            logMsg(`✈️ <b>[MLB 포스팅 승인]</b> ${teamName} <b>${p.name}</b> → ${p.mlbClub} 진출! (+180 EXP)`);
        } else {
            logMsg(`🙅 <b>[MLB 포스팅 거절]</b> ${teamName} ${roster[pIdx].name} 잔류 결정`);
        }
        maybeStartOffseasonFaMarket();
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function maybePostFaPlayerToMlb(teamName, player) {
        const current = Number(player.current) || 0;
        if (player.isInternalFA) return false;
        if (current < 13) return false;
        const chance = Math.min(0.60, 0.15 + (current - 13) * 0.12);
        if (Math.random() >= chance) return false;
        S.marketPool.fa = (S.marketPool.fa || []).filter(fa => fa.id !== player.id);
        player.hasMLBBadge = true;
        player.isMLBReturn = true;
        player.isFA = false;
        player.returnPath = 'FA';
        player.mlbClub = U.pickRandom(C.MLB_CLUBS);
        player.postedMLBYears = U.randInt(1, 3);
        player.mlbAbroadYears = 0; player.mlbStartCurrent = current;
        recordOverseasStint(player, player.mlbClub, S.currentYear);
        if (!Array.isArray(S.postedPlayersMap[teamName])) S.postedPlayersMap[teamName] = [];
        S.postedPlayersMap[teamName].push(player);
        recordPlayerMovement('FA 시장', player.mlbClub, [player], []);
        logMsg(`✈️ <b>[MLB 진출]</b> ${player.name} (${U.valToGrade(current)})이 FA 후 ${player.mlbClub}에 진출했습니다.`);
        return true;
    }

    function processResignAction(teamName, playerId, optionIdx, accept) {
        if (!S.isHost) return;
        if (root.BGM.UI && root.BGM.UI.playChimeSound) root.BGM.UI.playChimeSound();
        const list = S.resignCandidatesMap[teamName] || [];
        const cand = list.find(c => c.playerId === playerId);
        if (!cand || cand.decided) return;
        const roster = S.allTeamRosters[teamName] || [];
        const p = roster.find(x => x.id === playerId);
        cand.decided = true;

        if (accept && p && cand.options[optionIdx]) {
            const opt = cand.options[optionIdx];
            if (!canAffordContract(teamName, p.salary, opt.salary)) {
                cand.decided = false;
                logMsg(`샐러리캡 한도 초과: ${teamName} ${p.name} 재계약 불가 (최대 130%)`);
                if (root.BGM.Net) root.BGM.Net.broadcastGameState();
                return;
            }
            p.salary = opt.salary;
            p.contractYears = opt.years;
            if (p.isFA) { p.faType = 'internalFA'; p.isInternalFA = true; }
            p.isRookieContract = false;
            p.rookieContractLength = 0;
            p.rookieSeasonsCompleted = 0;
            p.isReleased = false;
            p.faDemandAdjusted = false;
            p.lastChangeReason = `📝 재계약 (${opt.label})`;
            logMsg(`📝 <b>[재계약 완료]</b> ${teamName} <b>${p.name}</b> (${opt.label})`);
        } else if (p) {
            p.contractYears = 0;
            if (p.isForeign) {
                p.retentionTeam = teamName;
                p.retentionYears = 1;
                p.foreignMarketYears = 0;
                const rosterIndex = roster.findIndex(x => x.id === p.id);
                if (rosterIndex >= 0) roster.splice(rosterIndex, 1);
                S.marketPool.foreign.push(p);
                logMsg(`🌍 <b>[용병 보류권 해제]</b> ${teamName} ${p.name} (보류권 보유)`);
            } else {
                const rosterIndex = roster.findIndex(x => x.id === p.id);
                if (rosterIndex >= 0) roster.splice(rosterIndex, 1);
                p.isFA = true;
                p.faType = 'externalFA'; p.isInternalFA = false;
                p.isReleased = true;
                p.faMarketYears = 1;
                p.marketEnteredYear = S.currentYear + 1;
                let enteredFA = false;
                if (isFAEligible(p)) {
                    applyFADemandPremium(p);
                    enteredFA = addFAToMarket(p);
                    if (enteredFA) recordPlayerMovement(teamName, 'FA 시장', [p], []);
                } else {
                    p.isFA = false;
                }
                if (enteredFA) maybePostFaPlayerToMlb(teamName, p);
                if (teamName === S.myTeamName && enteredFA) {
                    const faExp = Math.max(8, Math.round((Number(p.current) || 5) * 2.5 + (p.isLegend ? 8 : 0)));
                    grantGMExp(faExp, `대형 FA 보상 경험치 (${p.name}, ${U.valToGrade(p.current)})`);
                }
                logMsg(enteredFA
                    ? `👋 <b>[FA 이적 시장 진출]</b> ${teamName} ${p.name}`
                    : `👋 <b>[FA 시장 진입 불가]</b> ${teamName} ${p.name} (C- 미만 또는 이미 등록됨)`);
            }
        }
        maybeStartOffseasonFaMarket();
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function getDraftRankPotentialBonus(teamName) {
        const rank = S.standings.findIndex(team => team.name === teamName);
        const teamCount = S.standings.length;
        if (rank < 0 || teamCount < 2) return 0;
        // Standings run from first to last, so lower-ranked teams receive the larger bonus.
        return Math.round((rank / (teamCount - 1)) * 4) - 2;
    }

    function getCurrentDraftTurnTeam() {
        if (!Array.isArray(S.draftPool) || S.draftPool.length === 0) return null;
        const order = [...(S.standings || [])].reverse().map(t => t.name);
        if (order.length === 0) return null;
        const totalPicked = C.KBO_TEAMS.reduce((sum, team) => sum + (Number(S.draftPicksCountMap[team]) || 0), 0);
        if (totalPicked >= C.KBO_TEAMS.length * 4) return null;
        return order[totalPicked % order.length] || null;
    }

    function finishDraftIfNoTurnsRemain() {
        if (getCurrentDraftTurnTeam() || !S.draftPool.length) return;
        const undrafted = S.draftPool.length;
        S.draftPool = [];
        if (undrafted) logMsg(`📋 <b>[드래프트 종료]</b> 미지명 후보 ${undrafted}명은 이번 드래프트에서 제외되었습니다.`);
    }

    function processDraftPick(teamName, playerId) {
        if (!S.isHost) return;
        if (S.phase !== 'OFFSEASON' || S.offseasonStage !== 'DRAFT') return;
        if (root.BGM.UI && root.BGM.UI.playChimeSound) root.BGM.UI.playChimeSound();
        if (teamName !== getCurrentDraftTurnTeam() || (S.draftPicksCountMap[teamName] || 0) >= 4) return;
        const idx = S.draftPool.findIndex(p => p.id === playerId);
        if (idx === -1) return;
        const [p] = S.draftPool.splice(idx, 1);
        tryStarAwakening(p, teamName);
        revealDraftedPotential(p);
        p.tier = 2;
        recordTeamChange(p, teamName, S.currentYear);
        S.allTeamRosters[teamName].push(p);
        S.draftPicksCountMap[teamName] = (S.draftPicksCountMap[teamName] || 0) + 1;
        recordPlayerMovement('신인 드래프트', teamName, [], [p]);
        logMsg(`🎯 <b>[신인 지명]</b> ${teamName} → <b>${p.name}</b> (${p.position}, 잠재 ${U.valToGrade(p.potential)})`);
        processCpuDraftPicks();
        finishDraftIfNoTurnsRemain();
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function processCpuDraftPicks() {
        if (!S.isHost) return;
        const humans = new Set(S.playersInRoom.map(x => x.teamName));
        if (S.isSingleMode || humans.size === 0) humans.add(S.myTeamName);
        let guard = 0;
        while (S.draftPool.length && guard++ < 40) {
            const team = getCurrentDraftTurnTeam();
            if (!team || humans.has(team)) break;
            const rankBonus = getDraftRankPotentialBonus(team);
            const p = S.draftPool.reduce((best, x) => {
                const score = x.current * 2 + x.potential * 3 + rankBonus + (x.position === '선발' ? 0.2 : 0);
                const bestScore = best ? best.current * 2 + best.potential * 3 + rankBonus + (best.position === '선발' ? 0.2 : 0) : -Infinity;
                return !best || score > bestScore ? x : best;
            }, null);
            S.draftPool.splice(S.draftPool.indexOf(p), 1);
            tryStarAwakening(p, team);
            revealDraftedPotential(p);
            p.tier = 2;
            recordTeamChange(p, team, S.currentYear);
            S.allTeamRosters[team].push(p);
            S.draftPicksCountMap[team] = (S.draftPicksCountMap[team] || 0) + 1;
            recordPlayerMovement('신인 드래프트', team, [], [p]);
        }
    }

    function processDraftPass(teamName) {
        if (!S.isHost || S.phase !== 'OFFSEASON' || S.offseasonStage !== 'DRAFT' || teamName !== getCurrentDraftTurnTeam()) return;
        if ((S.draftPicksCountMap[teamName] || 0) >= 4) return;
        S.draftPicksCountMap[teamName] = (S.draftPicksCountMap[teamName] || 0) + 1;
        S.draftPassedMap[teamName] = true;
        logMsg(`✋ <b>[드래프트 지명 포기]</b> ${teamName} 이번 순번을 넘겼습니다.`);
        processCpuDraftPicks();
        finishDraftIfNoTurnsRemain();
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function startNextSeason() {
        if (!S.isHost) return;
        if (S.phase !== 'FA_MARKET') {
            logMsg('오프시즌과 FA 시장을 마친 뒤 새 시즌을 시작할 수 있습니다.');
            return;
        }
        if ((Number(S.faMarketRound) || 0) > 0 && getMarketTurnTeam('fa')) {
            logMsg('FA 1·2차 시장을 마친 뒤 새 시즌을 시작할 수 있습니다.');
            return;
        }
        normalizeFAMarketPool();
        if (root.BGM.UI && root.BGM.UI.playChimeSound) root.BGM.UI.playChimeSound();
        C.KBO_TEAMS.forEach(autoAssignFirstTierForTeam);
        if (root.BGM.Net) root.BGM.Net.resetAllReadies();

        C.KBO_TEAMS.forEach(team => {
            S.teamLastSeasonCapPenaltyMap[team] = Number(S.teamLastSeasonCapPenaltyMap[team]) || 0;
            S.teamDeadCapMap[team] = 0;
            S.emergencyRefillCountMap[team] = 0;

            if (Array.isArray(S.allTeamRosters[team])) {
                S.allTeamRosters[team] = S.allTeamRosters[team].filter(p => p.contractYears > 0);
                S.allTeamRosters[team].forEach(p => {
                    p.seasonStartCurrent = p.current;
                    p.warSeason = 0;
                    p.warSeasonRaw = 0;
                    p.warExpSeason = 0;
                    p.warExpSeasonRaw = 0;
                    p.expSeason = 0;
                });
            }
            syncRosterTeamHistory(team);
            S.draftPicksCountMap[team] = 0;
            S.draftPassedMap[team] = false;
            S.foreignSignedCountMap[team] = 0;
            S.faSignedCountMap[team] = 0;
            S.directTradeUsedMap[team] = false;
        });

        S.currentYear += 1;
        C.KBO_TEAMS.forEach(team => {
            (S.postedPlayersMap[team] || []).forEach(p => {
                if ((Number(p.lastAgeUpdateYear) || 0) < S.currentYear) {
                    p.age = (Number(p.age) || 24) + 1;
                    p.lastAgeUpdateYear = S.currentYear;
                }
            });
        });
        (S.postedPlayersMap['무소속'] || []).forEach(p => {
            if ((Number(p.lastAgeUpdateYear) || 0) < S.currentYear) {
                p.age = (Number(p.age) || 24) + 1;
                p.lastAgeUpdateYear = S.currentYear;
            }
        });
        S.phase = 'Q1_READY';
        S.tradeProposalsMap = {};
        S.resignCandidatesMap = {};
        S.foreignDraftOrder = [...C.KBO_TEAMS].sort(() => Math.random() - 0.5);
        S.marketPassedMap = { foreign: {}, fa: {} };
        S.marketTurnIdx = { foreign: 0, fa: 0 };

        const activeFA = [];
        const retiredFA = [];
        const discountedFA = [];
        (S.marketPool.fa || []).forEach(p => {
            if (!isFAEligible(p)) { retiredFA.push(p); return; }
            const enteredYear = Number(p.marketEnteredYear) || S.currentYear - 1;
            if (enteredYear >= S.currentYear) { activeFA.push(p); return; }
            p.faMarketYears = (Number(p.faMarketYears) || 1) + 1;
            const oldSal = Number(p.salary) || 1;
            p.salary = Math.max(1, Math.round(oldSal * 0.8 * 2) / 2);
            p.marketEnteredYear = S.currentYear;
            p.lastChangeReason = `🏷️ FA 미계약 연봉 조정 (${oldSal}억 → ${p.salary}억)`;
            discountedFA.push(`${p.name}(${oldSal}→${p.salary}억)`);
            activeFA.push(p);
        });
        S.marketPool.fa = activeFA;
        (S.marketPool.foreign || []).forEach(p => {
            p.foreignMarketYears = (Number(p.foreignMarketYears) || 0) + 1;
            if (p.retentionTeam) {
                p.retentionYears = Math.max(0, (Number(p.retentionYears) || 1) - 1);
                if (p.retentionYears <= 0) {
                    p.retentionTeam = '';
                    logMsg(`🌍 <b>[용병 보류권 만료]</b> ${p.name}은(는) 모든 구단과 계약할 수 있습니다.`);
                }
            }
        });
        if (discountedFA.length > 0) {
            logMsg(`🏷️ <b>[FA 미계약 할인]</b> ${discountedFA.join(', ')}`);
        }
        if (retiredFA.length > 0) {
            logMsg(`👋 <b>[FA 미계약 은퇴]</b> ${retiredFA.map(x => x.name).join(', ')} (${retiredFA.length}명)`);
        }

        generateMarketPool();
        ensureAIForeignSlots();
        enforcePlayerCap();
        resetStandings();
        S.psData = U.createInitialPsData();

        logMsg(`<b>[${S.currentYear}년 시즌 개막!]</b> 새로운 시즌이 시작되었습니다.`);
        alertPip(`${S.currentYear}년 시즌 개막!`);
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    // ─── Roster Utilities & Memory Optimization ─────────────────
    function enforcePlayerCap() {
        let total = 0;
        C.KBO_TEAMS.forEach(t => { total += (S.allTeamRosters[t] || []).length; });
        if (total <= C.MAX_PLAYERS_CAP) return 0;

        let removed = 0;
        C.KBO_TEAMS.forEach(t => {
            const roster = S.allTeamRosters[t] || [];
            while (roster.length > 36 && total > C.MAX_PLAYERS_CAP) {
                const idx = roster.findIndex(p => p.tier === 2 && p.age >= 26 && !p.isLegend && !p.isForeign && !p.isUntradeable && p.current <= 4);
                if (idx === -1) break;
                roster.splice(idx, 1);
                total--;
                removed++;
            }
        });
        return removed;
    }

    function isAIControlledTeam(teamName) {
        const humanTeams = new Set(S.playersInRoom.map(player => player.teamName));
        if (S.isSingleMode || humanTeams.size === 0) humanTeams.add(S.myTeamName);
        return !humanTeams.has(teamName);
    }

    function maintainAITeamRosterSize(teamName, minSize = 35, maxSize = 45) {
        if (!isAIControlledTeam(teamName)) return;
        const roster = S.allTeamRosters[teamName] || (S.allTeamRosters[teamName] = []);

        while (roster.length > maxSize) {
            const candidates = [...roster].sort((a, b) =>
                (Number(b.tier === 2) - Number(a.tier === 2)) ||
                ((Number(a.isForeign) + Number(a.isLegend) * 2 + Number(a.isUntradeable) * 4) - (Number(b.isForeign) + Number(b.isLegend) * 2 + Number(b.isUntradeable) * 4)) ||
                ((Number(a.current) || 0) - (Number(b.current) || 0)) ||
                ((Number(a.potential) || 0) - (Number(b.potential) || 0)) ||
                ((Number(b.age) || 0) - (Number(a.age) || 0))
            );
            const player = candidates[0];
            if (!player) break;
            roster.splice(roster.findIndex(p => p.id === player.id), 1);
            if (!player.isForeign) {
                player.isFA = true;
                player.faMarketYears = 1;
                player.marketEnteredYear = S.phase === 'OFFSEASON' ? S.currentYear + 1 : S.currentYear;
                player.isReleased = true;
                player.faDemandAdjusted = true;
                player.salary = Math.max(1, Math.round((Number(player.salary) || 1) * 0.8 * 2) / 2);
                addFAToMarket(player);
            }
        }

        while (roster.length < minSize) {
            const pos = U.pickRandom(C.POSITIONS);
            const current = U.randInt(1, 2);
            const p = createPlayer(pos, U.randInt(20, 24), current, U.randInt(current, 5), false, false, false, '', teamName);
            p.salary = getTeamSalary(teamName) + 1 <= getMaxTeamSalary(teamName) ? 1 : 0;
            p.contractYears = 3;
            p.tier = 2;
            recordTeamChange(p, teamName, S.currentYear);
            roster.push(p);
        }
    }

    function autoFillMissingPlayersForTeam(teamName) {
        const roster = S.allTeamRosters[teamName] || [];
        const minNeed = { '선발': 5, '불펜': 5, '포수': 2, '내야수': 5, '외야수': 4 };
        let added = 0;
        Object.entries(minNeed).forEach(([pos, need]) => {
            const have = roster.filter(p => p.position === pos).length;
            for (let i = have; i < need; i++) {
                const p = createPlayer(pos, U.randInt(20, 23), 2, U.randInt(4, 7), false, false, false, '', teamName);
                p.tier = 1;
                roster.push(p);
                added++;
            }
        });
        return added;
    }

    function autoFillMissingPlayers() {
        const added = autoFillMissingPlayersForTeam(S.myTeamName);
        if (added > 0) {
            logMsg(`🛠️ <b>[자동 보충]</b> ${S.myTeamName} 부족 포지션 육성선수 ${added}명 자동 충원`);
        }
    }

    function findPlayerById(id) {
        for (const t of C.KBO_TEAMS) {
            const p = (S.allTeamRosters[t] || []).find(x => x.id === id);
            if (p) return { player: p, team: t };
            const mp = (S.postedPlayersMap[t] || []).find(x => x.id === id);
            if (mp) return { player: mp, team: t, isPosted: true };
        }
        for (const [team, players] of Object.entries(S.postedPlayersMap || {})) {
            const player = (players || []).find(item => item.id === id);
            if (player) return { player, team: player.originTeam || (team === '무소속' ? '' : team), isPosted: true };
        }
        const m = [...(S.marketPool.foreign || []), ...(S.marketPool.fa || []), ...(S.draftPool || [])].find(x => x.id === id);
        if (m) return { player: m, team: '' };
        const archived = (S.war50Leaderboard || []).find(x => x.id === id);
        if (archived) return { player: archived, team: archived.currentTeam || '' };
        const careerRecord = (S.teamCareerWarRecords || []).find(x => x.id === id);
        return careerRecord ? { player: careerRecord, team: careerRecord.currentTeam || '' } : null;
    }

    root.BGM.Engine = {
        logMsg,
        alertPip,
        getMyRoster,
        getMyTotalSalary,
        getTeamLegacyBonuses,
        getFaContractOptions,
        getEffectiveCap,
        spendFaTokenForCap,
        signMultiYearExtension,
        signOffseasonExtension,
        grantGMExp,
        syncPlayerExpDerived,
        grantPlayerExp,
        createPlayer,
        recordTeamChange,
        syncRosterTeamHistory,
        assignLineupSlotsForRoster,
        calculateTeamPowerBreakdown,
        autoAssignFirstTierForTeam,
        resetStandings,
        generateMarketPool,
        startNewWorld,
        processQuarterlyGrowth,
        accrueWar,
        checkHallOfFameMilestone,
        simulateQuarter,
        advancePostseason,
        calculateTradeValue,
        isTradeable,
        generateCPUTradeProposals,
        processTradeAccept,
        processTradeDecline,
        generateTradeBlockOffers,
        applyDirectTrade,
        marketHumanOrder,
        getMarketTurnTeam,
        processMarketSign,
        processMarketPass,
        releasePlayer,
        prepareOffseason,
        ensureOverseasKoreans,
        advanceOffseasonToFa,
        processPostingDecision,
        processResignAction,
        getCurrentDraftTurnTeam,
        processDraftPick,
        processCpuDraftPicks,
        processDraftPass,
        startNextSeason,
        enforcePlayerCap,
        autoFillMissingPlayers,
        findPlayerById
    };
})(window);
