/* KBO GM Simulator v4.0 - Centralized State & Pure Helpers */
(function (root) {
    const C = root.BGM.C;
    const RULES = root.BGM.Rules;

    function createInitialPsData() {
        return {
            top5: [], currentRound: 'WC', gameNum: 1,
            teamA: null, teamB: null, winsA: 0, winsB: 0, targetWins: 0,
            wcWinner: null, wcLoser: null, semiWinner: null, semiPoLoser: null,
            poWinner: null, poLoser: null, ksWinner: null, ksRunnerUp: null
        };
    }

    const State = {
        // Network / Session
        peer: null,
        myPeerId: '',
        isHost: true,
        isSingleMode: false,
        guestConns: [],
        hostConn: null,
        playersInRoom: [],
        myGMName: '단장',
        myTeamName: '삼성 라이온즈',
        mySeasonReady: false,

        // Game Core
        currentYear: 2026,
        phase: 'Q1_READY',
        salaryCap: 120,
        playoffCapBonus: 0,
        gmLevel: 1,
        gmExp: 0,
        warScaleVersion: RULES.WAR.scaleVersion,

        // Maps
        teamDeadCapMap: {},
        teamLastSeasonCapPenaltyMap: {},
        directTradeUsedMap: {},
        emergencyRefillCountMap: {},
        aiOverCapYearsMap: {},
        aiTeamLifecycleMap: {},
        postedPlayersMap: {},
        postingCandidatesMap: {},
        teamHallOfFameMap: {},
        allTeamRosters: {},
        resignCandidatesMap: {},
        tradeProposalsMap: {},
        faSignedCountMap: {},
        foreignSignedCountMap: {},
        draftPicksCountMap: {},
        draftPassedMap: {},

        // Lists / Objects
        marketPool: { foreign: [], fa: [] },
        marketPreviewSummary: {},
        draftPool: [],
        foreignDraftOrder: [],
        marketPassedMap: { foreign: {}, fa: {} },
        marketTurnIdx: { foreign: 0, fa: 0 },
        standings: [],
        seasonHistory: [],
        awardsHistory: [],
        playerMovementLog: [],
        war50Leaderboard: [],
        teamCareerWarRecords: [],
        faTurnQueue: [],
        faMarketRound: 0,
        offseasonStage: 'DRAFT',
        seasonRevealStage: 0,
        seasonPresentationEnabled: true,
        foreignTurnQueue: [],
        faTokensMap: {},
        tokenCapBonusMap: {},
        psData: createInitialPsData(),
        logs: [],

        // UI State
        currentTab: 'roster',
        currentAcqSubTab: 'foreign',
        currentPosFilter: 'ALL',
        viewingTeamName: '',
        rosterSearchQuery: '',
        rosterSortField: 'current',
        rosterSortOrder: 'desc',
        myTradePosFilter: 'ALL',
        selectedMyTradePlayerId: null,
        currentTradeBlockOffers: [],
        warViewPos: 'ALL',       // ALL | pitcher | batter
        warViewMetric: 'season', // season | career
        warViewTeam: 'ALL',      // ALL | teamName
        warViewSearch: '',
        warViewLimit: 30,
        draftPositionFilter: 'ALL',
        draftSortField: 'position',
        draftSortOrder: 'asc',
        debugMode: false,
        historySubTab: 'seasons',
        soundVolume: 0.4,
        theme: (typeof localStorage !== 'undefined' && localStorage.getItem('bgm_theme')) || 'light'
    };

    // ─── Pure Utility Helpers ───────────────────────────────────
    let _idSeq = 0;
    function uid(prefix = 'p') {
        _idSeq = (_idSeq + 1) % 1000000;
        if (typeof crypto !== 'undefined' && crypto.randomUUID) {
            return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
        }
        return `${prefix}_${Date.now().toString(36)}_${_idSeq.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    }

    function escHTML(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[ch]));
    }

    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    function round1(val) {
        return Math.round((Number(val) || 0) * 10) / 10;
    }

    function round2(val) {
        return Math.round((Number(val) || 0) * 100) / 100;
    }

    function randInt(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    function pickRandom(arr) {
        return arr[Math.floor(Math.random() * arr.length)];
    }

    function getRandomKoreanName() {
        return pickRandom(C.KOR_LAST_NAMES) + pickRandom(C.KOR_FIRST_NAMES);
    }

    function getRandomForeignName() {
        return `${pickRandom(C.FOREIGN_FIRST)} ${pickRandom(C.FOREIGN_LAST)}`;
    }

    function valToGrade(val) {
        const idx = clamp(Math.round(Number(val) || 1) - 1, 0, C.SUB_GRADES.length - 1);
        return C.SUB_GRADES[idx];
    }

    function gradeToVal(g) {
        if (typeof g === 'number' && !Number.isNaN(g)) return g;
        const idx = C.SUB_GRADES.indexOf(g);
        return idx !== -1 ? idx + 1 : 6;
    }

    function safeWinRateNum(wins, losses) {
        const denom = (Number(wins) || 0) + (Number(losses) || 0);
        return denom > 0 ? (Number(wins) || 0) / denom : 0;
    }

    function formatWinRate(wins, losses) {
        return safeWinRateNum(wins, losses).toFixed(3);
    }

    // ─── Experience (EXP / 노련함) Helpers ───────────────────────
    function getExpInfo(expVal) {
        const exp = Math.max(0, Math.round(Number(expVal) || 0));
        let current = C.EXP_LEVELS[0];
        let next = null;
        for (let i = 0; i < C.EXP_LEVELS.length; i++) {
            if (exp >= C.EXP_LEVELS[i].minExp) {
                current = C.EXP_LEVELS[i];
                next = C.EXP_LEVELS[i + 1] || null;
            } else {
                break;
            }
        }
        const progress = next
            ? clamp((exp - current.minExp) / Math.max(1, next.minExp - current.minExp), 0, 1)
            : 1;
        return {
            exp,
            level: current.level,
            bonus: current.bonus,
            title: current.title,
            tier: current.tier,
            nextExp: next ? next.minExp : null,
            progressPct: Math.round(progress * 100)
        };
    }

    function getEffectiveRating(p) {
        if (!p) return 1;
        const info = getExpInfo(p.exp);
        return round2(clamp((Number(p.current) || 1) + info.bonus, 1, 16.5));
    }

    /**
     * 구버전 세이브/선수 객체 호환 보장: 누락된 경험치 및 정밀 WAR 필드를 자동 보정
     */
    function ensurePlayerFields(p, defaultTeam = '') {
        if (!p) return p;
        p.id = p.id || uid('p');
        p.name = p.name || '무명선수';
        p.position = C.POSITIONS.includes(p.position) ? p.position : '내야수';
        p.age = Number(p.age) || 24;
        p.current = clamp(Number(p.current) || 5, 1, 15);
        p.potential = clamp(Math.max(p.current, Number(p.potential) || p.current), 1, 15);
        p.form = round1(clamp(Number(p.form) || 0, -2, 1));
        if (p.isStarAwakened) {
            p.potential = clamp(Math.max(9, p.current, p.potential), 1, 15);
            p.scoutPotMin = p.potential;
            p.scoutPotMax = p.potential;
            p.scoutTier = 'elite';
        }
        p.peakCurrent = Math.max(Number(p.peakCurrent) || p.current, p.current);
        p.startCurrent = Number(p.startCurrent) || p.current;
        p.seasonStartCurrent = Number(p.seasonStartCurrent) || p.current;
        const salary = Number(p.salary);
        p.salary = Number.isFinite(salary)
            ? (salary <= 0 ? 0 : Math.max(0.5, Math.round(salary * 2) / 2))
            : 1;
        p.contractYears = Number.isFinite(Number(p.contractYears)) ? Number(p.contractYears) : 1;
        if (!p.faType) {
            const initialContract = root.BGM.INITIAL_CONTRACTS_2026?.[defaultTeam]?.[p.name];
            p.faType = initialContract?.type || (p.isFA ? 'externalFA' : 'annual');
        }
        p.isInternalFA = p.isInternalFA === true || p.faType === 'internalFA';
        p.tier = p.tier === 1 ? 1 : (p.tier === 0 ? 0 : 2);
        p.teamTenure = Number(p.teamTenure) || 1;

        // WAR precision raw values (prevents quarterly rounding drift!)
        if (typeof p.warSeasonRaw !== 'number') p.warSeasonRaw = Number(p.warSeason) || 0;
        if (typeof p.warCareerRaw !== 'number') p.warCareerRaw = Number(p.warCareer) || 0;
        if (typeof p.warExpSeasonRaw !== 'number') p.warExpSeasonRaw = 0;
        if (typeof p.warExpCareerRaw !== 'number') p.warExpCareerRaw = 0;
        p.warSeason = round1(p.warSeasonRaw);
        p.warCareer = round1(p.warCareerRaw);
        p.warExpSeason = round1(p.warExpSeasonRaw);
        p.warExpCareer = round1(p.warExpCareerRaw);

        // Experience (EXP) initialization for legacy players
        if (typeof p.exp !== 'number' || Number.isNaN(p.exp)) {
            const ageYears = Math.max(0, p.age - 20);
            const warSeed = Math.max(0, p.warCareerRaw * 16);
            const mlbSeed = p.hasMLBBadge ? 260 : 0;
            const legendSeed = p.isLegend ? 110 : 0;
            const foreignSeed = p.isForeign ? 180 : 0;
            p.exp = Math.round(ageYears * 45 + warSeed + mlbSeed + legendSeed + foreignSeed);
        }
        if (typeof p.expSeason !== 'number') p.expSeason = 0;
        const info = getExpInfo(p.exp);
        p.expLevel = info.level;
        p.veteranBonus = info.bonus;
        p.effectiveCurrent = round2(clamp(p.current + info.bonus, 1, 16.5));

        if (!p.teamWarMap || typeof p.teamWarMap !== 'object') {
            p.teamWarMap = defaultTeam ? { [defaultTeam]: p.warCareer } : {};
        }
        if (!p.teamWarRawMap || typeof p.teamWarRawMap !== 'object') {
            p.teamWarRawMap = Object.fromEntries(Object.entries(p.teamWarMap).map(([team, war]) => [team, Number(war) || 0]));
        }
        if (!Array.isArray(p.growthHistory)) p.growthHistory = [];
        if (!Array.isArray(p.yearlyStats)) p.yearlyStats = [];
        p.yearlyStats.forEach(stat => {
            if (!Array.isArray(stat.teamSegments)) {
                stat.teamSegments = [{ team: stat.team || defaultTeam || '', war: Number(stat.war) || 0, warRaw: Number(stat.war) || 0, quarters: 1, quarterNumbers: [] }];
            } else stat.teamSegments.forEach(segment => {
                if (typeof segment.warRaw !== 'number') segment.warRaw = Number(segment.war) || 0;
            });
        });
        if (!Array.isArray(p.teamHistory)) {
            p.teamHistory = defaultTeam ? [{ startYear: State.currentYear, endYear: State.currentYear, team: defaultTeam }] : [];
        }
        p.teamHistory.forEach(history => {
            history.startQuarter = Number(history.startQuarter) || 1;
            history.endQuarter = Number(history.endQuarter) || 4;
        });
        if (!Array.isArray(p.championships)) p.championships = [];
        return p;
    }

    function getFullGameStatePayload() {
        return {
            version: C.VERSION,
            currentYear: State.currentYear,
            myTeamName: State.myTeamName,
            phase: State.phase,
            salaryCap: State.salaryCap,
            playoffCapBonus: State.playoffCapBonus,
            gmLevel: State.gmLevel,
            gmExp: State.gmExp,
            warScaleVersion: State.warScaleVersion,
            teamDeadCapMap: State.teamDeadCapMap,
            teamLastSeasonCapPenaltyMap: State.teamLastSeasonCapPenaltyMap,
            directTradeUsedMap: State.directTradeUsedMap,
            emergencyRefillCountMap: State.emergencyRefillCountMap,
            aiOverCapYearsMap: State.aiOverCapYearsMap,
            aiTeamLifecycleMap: State.aiTeamLifecycleMap,
            postedPlayersMap: State.postedPlayersMap,
            postingCandidatesMap: State.postingCandidatesMap,
            teamHallOfFameMap: State.teamHallOfFameMap,
            allTeamRosters: State.allTeamRosters,
            marketPool: State.marketPool,
            marketPreviewSummary: State.marketPreviewSummary,
            draftPool: State.draftPool,
            resignCandidatesMap: State.resignCandidatesMap,
            tradeProposalsMap: State.tradeProposalsMap,
            faSignedCountMap: State.faSignedCountMap,
            foreignSignedCountMap: State.foreignSignedCountMap,
            draftPicksCountMap: State.draftPicksCountMap,
            draftPassedMap: State.draftPassedMap,
            foreignDraftOrder: State.foreignDraftOrder,
            marketPassedMap: State.marketPassedMap,
            marketTurnIdx: State.marketTurnIdx,
            standings: State.standings,
            seasonHistory: State.seasonHistory,
            awardsHistory: State.awardsHistory,
            playerMovementLog: State.playerMovementLog,
            war50Leaderboard: State.war50Leaderboard,
            teamCareerWarRecords: State.teamCareerWarRecords,
            faTurnQueue: State.faTurnQueue,
            faMarketRound: State.faMarketRound,
            offseasonStage: State.offseasonStage,
            seasonRevealStage: State.seasonRevealStage,
            foreignTurnQueue: State.foreignTurnQueue,
            faTokensMap: State.faTokensMap,
            tokenCapBonusMap: State.tokenCapBonusMap,
            playersInRoom: State.playersInRoom,
            psData: State.psData
        };
    }

    function migrateAndApplyState(data) {
        if (!data || typeof data !== 'object') throw new Error('유효하지 않은 게임 데이터입니다.');
        const savedTeam = data.myTeamName || (Array.isArray(data.playersInRoom) && data.playersInRoom.find(p => p && p.teamName)?.teamName);
        if (savedTeam && C.TEAM_MARKET_SIZES[savedTeam]) State.myTeamName = savedTeam;
        State.currentYear = Number(data.currentYear) || 2026;
        State.warScaleVersion = Number(data.warScaleVersion) || 1;
        State.phase = data.phase || 'Q1_READY';
        State.playoffCapBonus = Number(data.playoffCapBonus) || 0;
        State.gmLevel = Number(data.gmLevel) || 1;
        State.gmExp = Number(data.gmExp) || 0;
        State.teamDeadCapMap = data.teamDeadCapMap || {};
        State.teamLastSeasonCapPenaltyMap = data.teamLastSeasonCapPenaltyMap || {};
        State.directTradeUsedMap = data.directTradeUsedMap || {};
        State.emergencyRefillCountMap = data.emergencyRefillCountMap || {};
        State.aiOverCapYearsMap = data.aiOverCapYearsMap || {};
        State.aiTeamLifecycleMap = data.aiTeamLifecycleMap || {};
        State.postedPlayersMap = data.postedPlayersMap || {};
        State.postingCandidatesMap = data.postingCandidatesMap || {};
        State.teamHallOfFameMap = data.teamHallOfFameMap || {};
        State.allTeamRosters = data.allTeamRosters || {};
        State.marketPool = data.marketPool || { foreign: [], fa: [] };
        if (!Array.isArray(State.marketPool.foreign)) State.marketPool.foreign = [];
        if (!Array.isArray(State.marketPool.fa)) State.marketPool.fa = [];
        State.marketPreviewSummary = data.marketPreviewSummary || {};
        State.draftPool = Array.isArray(data.draftPool) ? data.draftPool : [];
        State.resignCandidatesMap = data.resignCandidatesMap || {};
        State.tradeProposalsMap = data.tradeProposalsMap || {};
        State.faSignedCountMap = data.faSignedCountMap || {};
        State.foreignSignedCountMap = data.foreignSignedCountMap || {};
        State.draftPicksCountMap = data.draftPicksCountMap || {};
        State.draftPassedMap = data.draftPassedMap || {};
        State.foreignDraftOrder = Array.isArray(data.foreignDraftOrder) ? data.foreignDraftOrder : [...C.KBO_TEAMS];
        State.marketPassedMap = data.marketPassedMap || { foreign: {}, fa: {} };
        State.marketTurnIdx = data.marketTurnIdx || { foreign: 0, fa: 0 };
        State.standings = Array.isArray(data.standings) ? data.standings : [];
        State.seasonHistory = Array.isArray(data.seasonHistory) ? data.seasonHistory : [];
        State.awardsHistory = Array.isArray(data.awardsHistory) ? data.awardsHistory : [];
        State.playerMovementLog = Array.isArray(data.playerMovementLog) ? data.playerMovementLog : [];
        State.war50Leaderboard = Array.isArray(data.war50Leaderboard) ? data.war50Leaderboard : [];
        State.teamCareerWarRecords = Array.isArray(data.teamCareerWarRecords) ? data.teamCareerWarRecords : [];
        State.faTurnQueue = Array.isArray(data.faTurnQueue) ? data.faTurnQueue : [];
        State.faMarketRound = Number(data.faMarketRound) || 0;
        State.offseasonStage = data.offseasonStage || 'DRAFT';
        State.seasonRevealStage = Number(data.seasonRevealStage) || 0;
        State.foreignTurnQueue = Array.isArray(data.foreignTurnQueue) ? data.foreignTurnQueue : [];
        State.faTokensMap = data.faTokensMap || {};
        State.tokenCapBonusMap = data.tokenCapBonusMap || {};
        if (Array.isArray(data.playersInRoom)) State.playersInRoom = data.playersInRoom;
        State.psData = data.psData || createInitialPsData();

        if (State.warScaleVersion < RULES.WAR.scaleVersion) {
            // 구버전 세이브의 선수 기록과 명예 기록을 같은 비율로 조정해 화면 합계를 일치시킵니다.
            const scaleWarFields = (value, factor) => {
                if (!value || typeof value !== 'object') return;
                if (Array.isArray(value)) { value.forEach(item => scaleWarFields(item, factor)); return; }
                Object.entries(value).forEach(([key, item]) => {
                    const normalizedKey = key.toLowerCase();
                    if (typeof item === 'number' && normalizedKey.includes('war')) value[key] = item * factor;
                    else if ((normalizedKey === 'teamwarmap' || normalizedKey === 'teamwarrawmap') && item && typeof item === 'object') {
                        Object.keys(item).forEach(team => { if (Number.isFinite(Number(item[team]))) item[team] = Number(item[team]) * factor; });
                    } else scaleWarFields(item, factor);
                });
            };
            const warHistory = [State.allTeamRosters, State.postedPlayersMap, State.marketPool, State.seasonHistory, State.awardsHistory,
                State.war50Leaderboard, State.teamCareerWarRecords, State.teamHallOfFameMap];
            while (State.warScaleVersion < RULES.WAR.scaleVersion) {
                const factor = RULES.WAR.migrationFactors[State.warScaleVersion];
                if (!factor) break;
                warHistory.forEach(value => scaleWarFields(value, factor));
                State.warScaleVersion += 1;
            }
            State.warScaleVersion = RULES.WAR.scaleVersion;
        }

        if (C.TEAM_MARKET_SIZES[State.myTeamName]) {
            State.salaryCap = C.TEAM_MARKET_SIZES[State.myTeamName].baseCap;
        } else {
            State.salaryCap = Number(data.salaryCap) || 100;
        }

        // Normalize all players for v1 EXP & WAR precision fields
        C.KBO_TEAMS.forEach(t => {
            if (!Array.isArray(State.allTeamRosters[t])) State.allTeamRosters[t] = [];
            State.allTeamRosters[t].forEach(p => {
                ensurePlayerFields(p, t);
                if ((Number(p.contractYears) || 0) > 0) {
                    p.isReleased = false;
                    p.faDemandAdjusted = false;
                }
            });
            if (Array.isArray(State.postedPlayersMap[t])) {
                State.postedPlayersMap[t].forEach(p => ensurePlayerFields(p, t));
            }
        });
        Object.entries(State.postedPlayersMap).forEach(([team, players]) => {
            if (!C.KBO_TEAMS.includes(team) && Array.isArray(players)) players.forEach(p => ensurePlayerFields(p, p.originTeam || ''));
        });
        const rosterOwnerById = new Map();
        C.KBO_TEAMS.forEach(team => {
            (State.allTeamRosters[team] || []).forEach(player => {
                const id = player.id;
                const lastTeam = (player.teamHistory || []).at(-1)?.team;
                const priority = Number(lastTeam === team) * 100 + Number((Number(player.contractYears) || 0) > 0) * 10;
                const saved = rosterOwnerById.get(id);
                if (!saved || priority > saved.priority) rosterOwnerById.set(id, { team, priority });
            });
        });
        C.KBO_TEAMS.forEach(team => {
            const seen = new Set();
            State.allTeamRosters[team] = (State.allTeamRosters[team] || []).filter(player => {
                if (rosterOwnerById.get(player.id)?.team !== team || seen.has(player.id)) return false;
                seen.add(player.id);
                return true;
            });
        });
        State.marketPool.foreign.forEach(p => ensurePlayerFields(p));
        State.marketPool.fa.forEach(p => ensurePlayerFields(p));
        const savedFaIds = new Set(State.marketPool.fa.map(p => p.id));
        C.KBO_TEAMS.forEach(team => {
            State.allTeamRosters[team] = (State.allTeamRosters[team] || []).filter(player => {
                const current = Number(player.current) || 0;
                const faEligible = current >= 5 && (current >= (State.currentYear <= 2029 ? 5 : 6) || getExpInfo(player.exp).level >= 5);
                const staleExpiredFaCopy = savedFaIds.has(player.id) && faEligible && (Number(player.contractYears) || 0) <= 0 && (player.isFA || player.isReleased);
                return !staleExpiredFaCopy;
            });
        });
        const unavailableFaIds = new Set([
            ...C.KBO_TEAMS.flatMap(team => State.allTeamRosters[team] || []),
            ...Object.values(State.postedPlayersMap || {}).flat()
        ].map(p => p.id));
        const seenFaIds = new Set();
        State.marketPool.fa = State.marketPool.fa.filter(p => {
            const current = Number(p.current) || 0;
            const eligible = current >= 5 && (current >= (State.currentYear <= 2029 ? 5 : 6) || getExpInfo(p.exp).level >= 5);
            if (!eligible || unavailableFaIds.has(p.id) || seenFaIds.has(p.id)) return false;
            seenFaIds.add(p.id);
            return true;
        });
        State.marketPool.fa.forEach(p => {
            if (p.faDemandAdjusted) return;
            if (p.isReleased) { p.faDemandAdjusted = true; return; }
            const base = root.BGM.Economy?.estimateSalary(p.current, false) || Number(p.salary) || 1;
            const premium = Number(root.BGM.Economy?.RULES?.FA_MARKET?.DEMAND_PREMIUM) || 1.35;
            p.salary = Math.max(0.5, Math.round(Math.max(base * premium, (Number(p.salary) || 1) * 1.15) * 2) / 2);
            p.faDemandAdjusted = true;
        });
        State.draftPool.forEach(p => ensurePlayerFields(p));
        C.KBO_TEAMS.forEach(team => {
            (State.allTeamRosters[team] || []).forEach(p => {
                if ((Number(p.warCareer) || 0) >= 50 && !State.war50Leaderboard.some(saved => saved.id === p.id)) {
                    State.war50Leaderboard.push({ ...p, currentTeam: team });
                }
            });
            (State.postedPlayersMap[team] || []).forEach(p => {
                if ((Number(p.warCareer) || 0) >= 50 && !State.war50Leaderboard.some(saved => saved.id === p.id)) {
                    State.war50Leaderboard.push({ ...p, currentTeam: team });
                }
                if (Object.values(p.teamWarMap || {}).some(war => Math.abs(Number(war) || 0) > 0) && !State.teamCareerWarRecords.some(saved => saved.id === p.id)) {
                    State.teamCareerWarRecords.push({ ...p, currentTeam: team });
                }
            });
            (State.allTeamRosters[team] || []).forEach(p => {
                if (Object.values(p.teamWarMap || {}).some(war => Math.abs(Number(war) || 0) > 0) && !State.teamCareerWarRecords.some(saved => saved.id === p.id)) {
                    State.teamCareerWarRecords.push({ ...p, currentTeam: team });
                }
            });
            const honors = State.teamHallOfFameMap[team] || {};
            [...(honors.hallOfFame || []), ...(honors.retiredNumbers || [])].forEach(entry => {
                if (entry.id && !State.teamCareerWarRecords.some(saved => saved.id === entry.id)) {
                    State.teamCareerWarRecords.push({ ...entry, currentTeam: team, teamWarMap: { [team]: Number(entry.teamWar) || 0 } });
                }
            });
        });

        const me = State.playersInRoom.find(p => p.peerId === State.myPeerId);
        if (me) State.mySeasonReady = !!me.isSeasonReady;
    }

    root.BGM.State = State;
    root.BGM.U = {
        createInitialPsData,
        uid,
        escHTML,
        clamp,
        round1,
        round2,
        randInt,
        pickRandom,
        getRandomKoreanName,
        getRandomForeignName,
        valToGrade,
        gradeToVal,
        safeWinRateNum,
        formatWinRate,
        getExpInfo,
        getEffectiveRating,
        ensurePlayerFields,
        getFullGameStatePayload,
        migrateAndApplyState
    };
})(window);
