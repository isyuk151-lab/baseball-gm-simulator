/* KBO GM Simulator v1.0 - Core Simulation Engine (EXP + Veteran + Precision WAR) */
(function (root) {
    const C = root.BGM.C;
    const U = root.BGM.U;
    const S = root.BGM.State;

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

    function getMyRoster() {
        return S.allTeamRosters[S.myTeamName] || [];
    }

    function getMyTotalSalary() {
        return getMyRoster().reduce((s, p) => s + (Number(p.salary) || 0), 0);
    }

    function getTeamLegacyBonuses(teamName) {
        const hof = S.teamHallOfFameMap[teamName] || { retiredNumbers: [], hallOfFame: [], mlbAlumni: [] };
        const retiredCount = (hof.retiredNumbers || []).length;
        const hofCount = (hof.hallOfFame || []).length;
        const mlbIds = new Set();
        (S.postedPlayersMap[teamName] || []).forEach(p => mlbIds.add(p.id));
        (hof.mlbAlumni || []).forEach(p => mlbIds.add(p.id));
        const mlbCount = mlbIds.size;

        return {
            retiredCount,
            hofCount,
            mlbCount,
            capBonus: Math.min(5, retiredCount * 1.0) + Math.min(3, hofCount * 0.5),
            expBonus: mlbCount * 2,
            legendBonusChance: Math.min(0.10, mlbCount * 0.01)
        };
    }

    function getEffectiveCap(teamName) {
        const info = C.TEAM_MARKET_SIZES[teamName] || { baseCap: 100 };
        const legacy = getTeamLegacyBonuses(teamName);
        const penalty = S.teamLastSeasonCapPenaltyMap[teamName] || 0;
        const tokenBonus = Number(S.tokenCapBonusMap[teamName]) || 0;
        const bonus = (teamName === S.myTeamName ? S.playoffCapBonus : 0) + legacy.capBonus + tokenBonus;
        return Math.max(60, U.round1(info.baseCap + bonus - penalty));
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
        const baseSal = estimateSalary(p.current, false);
        const premium = Math.max(1, Math.round(baseSal * 0.25)); // 다년계약 프리미엄
        const newSal = Math.max(p.salary + 1, baseSal + premium);
        p.salary = newSal;
        p.contractYears = extYears;
        p.lastChangeReason = `📝 비FA 다년계약 (${extYears}년 연${newSal}억)`;
        logMsg(`📝 <b>[비FA 다년계약]</b> ${teamName} <b>${p.name}</b> ${extYears}년 / 연 ${newSal}억 (프리미엄 포함)`);
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
        return true;
    }

    function grantGMExp(amount, reason) {
        const pts = Math.max(0, Math.round(Number(amount) || 0));
        if (pts <= 0) return;
        S.gmExp += pts;
        let leveled = false;
        while (S.gmExp >= S.gmLevel * 50) {
            S.gmExp -= S.gmLevel * 50;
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
    function estimateSalary(curr, isForeign) {
        let base = C.MARKET_SALARY_TABLE[Math.round(curr)] || 1;
        if (isForeign) {
            const fSal = curr <= 4 ? 1 : Math.max(1, Math.round(base * 0.8));
            return Math.min(10, fSal); // 용병 연봉 상한 10억
        }
        return curr <= 4 ? 1 : Math.max(1, Math.round(base));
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
            current: curr,
            potential: pot,
            peakCurrent: curr,
            startCurrent: curr,
            seasonStartCurrent: curr,
            exp: initialExp,
            expSeason: 0,
            expLevel: 1,
            veteranBonus: 0,
            effectiveCurrent: curr,
            warSeason: 0,
            warCareer: 0,
            warSeasonRaw: 0,
            warCareerRaw: 0,
            warExpSeason: 0,
            warExpCareer: 0,
            warExpSeasonRaw: 0,
            warExpCareerRaw: 0,
            salary: sal,
            contractYears: cYears,
            tier: 2,
            isLegend: !!isLegend,
            isForeign: !!isForeign,
            isFA: !!isFA,
            isToxic: false,
            lockState: 0,
            isLockedToTier2: false,
            isUntradeable: false,
            teamTenure: 1,
            hasMLBBadge: false,
            postedMLBYears: 0,
            mlbClub: '',
            originTeam: initialTeam || '',
            lastChangeReason: '🔄 신규 계약',
            growthHistory: [],
            yearlyStats: [],
            teamWarMap: initialTeam ? { [initialTeam]: 0 } : {},
            teamHistory: initialTeam ? [{ startYear: S.currentYear, endYear: S.currentYear, team: initialTeam }] : [],
            championships: []
        };
        syncPlayerExpDerived(p);
        return p;
    }

    function recordTeamChange(player, newTeamName, year) {
        if (!player || !newTeamName) return;
        if (!Array.isArray(player.teamHistory)) player.teamHistory = [];
        const last = player.teamHistory[player.teamHistory.length - 1];
        if (last && last.team === newTeamName) {
            last.endYear = year;
        } else {
            player.teamHistory.push({ startYear: year, endYear: year, team: newTeamName });
            player.teamTenure = 1;
        }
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
        const effA = U.getEffectiveRating(a);
        const effB = U.getEffectiveRating(b);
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
        const wTot   = { '선발': 0, '불펜': 0, '포수': 0, '내야수': 0, '외야수': 0 };

        let expLvSum = 0;
        let expLvCount = 0;

        slots.forEach(slot => {
            const g = slot.group === '지명타자' ? '내야수' : slot.group;
            const rawVal = slot.player ? Number(slot.player.current) || 1 : 1.0;
            const effVal = slot.player ? U.getEffectiveRating(slot.player) : 1.0;
            effSum[g] += effVal * slot.weight;
            rawSum[g] += rawVal * slot.weight;
            wTot[g] += slot.weight;
            if (slot.player) {
                expLvSum += U.getExpInfo(slot.player.exp).level;
                expLvCount += 1;
            }
        });

        const posPowerRaw = {};
        const posPowerEff = {};
        let rawOverall = 0;
        let overall = 0;

        groups.forEach(g => {
            const r = wTot[g] > 0 ? rawSum[g] / wTot[g] : 1.0;
            const e = wTot[g] > 0 ? effSum[g] / wTot[g] : 1.0;
            posPowerRaw[g] = r;
            posPowerEff[g] = e;
            const w = C.POS_WEIGHTS[g] || 0;
            rawOverall += r * w;
            overall += e * w;
        });

        return {
            overallNum: U.round2(overall),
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
            return realData.slice(0, 35).map(([name, pos, birthYear, curr, pot, isForeign, isLegend]) => {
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
                const p = createPlayer(pos, age, adjCurr, adjPot, !!isForeign, false, !!isLegend, name, teamName);
                p.salary = estimateSalary(adjCurr, !!isForeign);
                if (isForeign) {
                    p.contractYears = 1;
                    p.retentionTeam = teamName;
                } else if (age <= 24) {
                    p.contractYears = 3;
                    if (adjCurr <= 6) p.salary = 1;
                } else if (age <= 32) {
                    p.contractYears = 2;
                } else {
                    p.contractYears = 1;
                }
                // Real 2026-2027 FA contracts (game-balanced salaries)
                const faOverrides = {
                    '구자욱': { years: 4, salary: 14 },
                    '원태인': { years: 3, salary: 13 },
                    '홍창기': { years: 3, salary: 10 },
                    '양의지': { years: 2, salary: 10 },
                    '최지훈': { years: 3, salary: 8 },
                    '정수빈': { years: 3, salary: 6 },
                    '김태군': { years: 2, salary: 4 },
                    '문승원': { years: 2, salary: 4 },
                    '김상수': { years: 2, salary: 4 },
                    '전병우': { years: 2, salary: 2 },
                    '오태곤': { years: 2, salary: 2 }
                };
                if (!isForeign && faOverrides[name]) {
                    p.contractYears = faOverrides[name].years;
                    p.salary = faOverrides[name].salary;
                    p.isFA = true;
                }
                return p;
            });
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

    function buildFaTurnQueue() {
        const humans = marketHumanOrder();
        const tickets = [];
        humans.forEach(t => {
            tickets.push(t, t, t); // 3 tickets per player
        });
        // Fisher-Yates shuffle -> e.g. [키움, 키움, 롯데, 두산, 두산, 롯데]
        for (let i = tickets.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const tmp = tickets[i];
            tickets[i] = tickets[j];
            tickets[j] = tmp;
        }
        S.faTurnQueue = tickets;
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
        // Keep existing retained foreign players released at offseason
        const retained = (S.marketPool && Array.isArray(S.marketPool.foreign))
            ? S.marketPool.foreign.filter(p => p && p.retentionTeam)
            : [];
        const foreign = [...retained];
        while (foreign.length < 10) {
            const pos = foreign.length % 3 === 0 ? '외야수' : (foreign.length % 4 === 0 ? '내야수' : (foreign.length % 5 === 0 ? '불펜' : '선발'));
            // A- (11) is rare elite foreign ace!
            const roll = Math.random();
            const curr = roll < 0.10 ? 11 : (roll < 0.40 ? 10 : (roll < 0.80 ? 9 : 8));
            const pot = Math.min(11, curr + (curr < 11 && Math.random() < 0.25 ? 1 : 0));
            foreign.push(createPlayer(pos, U.randInt(25, 31), curr, pot, true, false, false, ''));
        }

        // Keep real FAs from contract expirations; avoid generic filler FAs.
        const fa = [];
        const existingFA = (S.marketPool && Array.isArray(S.marketPool.fa)) ? S.marketPool.fa : [];
        existingFA.forEach(p => fa.push(U.ensurePlayerFields(p)));

        // Very rare special origin spawns: 독립야구 출신 or 해외 리턴
        if (Math.random() < 0.25) {
            const pos = U.pickRandom(C.POSITIONS);
            const p = createPlayer(pos, U.randInt(24, 28), U.randInt(5, 7), U.randInt(7, 9), false, true, false, '');
            p.isIndy = true;
            p.faMarketYears = 1;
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
            p.faMarketYears = 1;
            grantPlayerExp(p, 200);
            p.lastChangeReason = '✈️ 해외리그 리턴 FA';
            fa.push(p);
        }

        S.marketPool = {
            foreign: foreign.slice(0, 14),
            fa: fa.slice(0, 14)
        };
        buildFaTurnQueue();
        buildForeignTurnQueue();
    }

    function startNewWorld(isSingle) {
        S.isSingleMode = !!isSingle;
        S.isHost = true;
        S.currentYear = 2027;
        S.phase = 'Q1_READY';
        S.gmLevel = 1;
        S.gmExp = 0;
        S.playoffCapBonus = 0;
        S.seasonHistory = [];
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

        S.foreignDraftOrder = [...C.KBO_TEAMS].sort(() => Math.random() - 0.5);
        S.salaryCap = (C.TEAM_MARKET_SIZES[S.myTeamName] || { baseCap: 110 }).baseCap;
        generateMarketPool();
        resetStandings();

        logMsg(`<b>[${S.currentYear}년 v1.0 개막]</b> 10개 구단 선수단, 경험치(EXP)·노련함 시스템 및 정밀 WAR 엔진이 초기화되었습니다.`);
        alertPip(`${S.currentYear}년 시즌 개막 준비 완료`);
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    // ─── Quarterly Growth & Experience Gain ─────────────────────
    function processQuarterlyGrowth(qNum) {
        const levelUpMsgs = [];
        C.KBO_TEAMS.forEach(team => {
            const roster = S.allTeamRosters[team] || [];
            const legacy = getTeamLegacyBonuses(team);
            const growthBuff = legacy.growthBonus || 0;

            // Build slot role lookup for EXP gain
            const slots = assignLineupSlotsForRoster(roster);
            const roleMap = {};
            slots.forEach(s => {
                if (s.player) roleMap[s.player.id] = { role: s.role, weight: s.weight };
            });

            roster.forEach(p => {
                const oldCurr = p.current;
                const oldPot = p.potential;
                const gap = p.potential - p.current;
                const legendBonus = p.isLegend ? 0.20 : 0.0;

                // 1) Ability Growth / Aging Curve
                if (p.age >= 19 && p.age <= 24) {
                    if (gap > 0) {
                        const prob = (0.70 + gap * 0.10 + legendBonus + growthBuff) / 4;
                        if (Math.random() < prob) {
                            p.current = Math.min(p.potential, p.current + 1);
                            p.peakCurrent = Math.max(p.peakCurrent || 0, p.current);
                            p.lastChangeReason = `⚡ Q${qNum} 유망주 성장 (+1)`;
                        }
                    }
                } else if (p.age >= 25) {
                    if (p.age >= 26 && gap >= 2) {
                        if (Math.random() < 0.125) {
                            p.current = Math.min(15, p.current + 1);
                            p.potential = Math.max(p.current, p.potential - 1);
                            p.peakCurrent = Math.max(p.peakCurrent || 0, p.current);
                            p.lastChangeReason = `🔄 Q${qNum} 기량 수렴 (+1 / 잠재 -1)`;
                        }
                    } else if (gap > 0) {
                        const prob = (0.25 + gap * 0.05 + legendBonus + growthBuff) / 4;
                        if (Math.random() < prob) {
                            p.current = Math.min(p.potential, p.current + 1);
                            p.peakCurrent = Math.max(p.peakCurrent || 0, p.current);
                            p.lastChangeReason = `⚡ Q${qNum} 전성기 만개 (+1)`;
                        }
                    }
                    if (p.age >= 30) {
                        const declineProb = Math.min(0.90, 0.30 + (p.age - 30) * 0.10) / 4;
                        if (Math.random() < declineProb) {
                            p.current = Math.max(1, p.current - 1);
                            if (!p.isLegend) {
                                p.potential = Math.max(p.current, p.potential - 1);
                                p.lastChangeReason = `📉 Q${qNum} 노화 에이징커브 (-1)`;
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

        if (levelUpMsgs.length > 0) {
            logMsg(`⭐ <b>[노련함 레벨업]</b> ${levelUpMsgs.slice(0, 8).join(', ')}${levelUpMsgs.length > 8 ? ` 외 ${levelUpMsgs.length - 8}명` : ''}`);
        }
    }

    // ─── Precision WAR Calculation (Uses Lineup Slots + EXP Split!) ──
    function accrueWar() {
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
                const scale = share * posW * 4.5;
                const abilityWar = (Number(p.current) - 4) * scale;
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
                p.teamWarMap[team] = U.round1((Number(p.teamWarMap[team]) || 0) + totalWar);

                if (!Array.isArray(p.yearlyStats)) p.yearlyStats = [];
                let yr = p.yearlyStats.find(s => s.year === S.currentYear);
                if (!yr) {
                    yr = {
                        year: S.currentYear, team, current: p.current, potential: p.potential,
                        expLevel: p.expLevel, war: p.warSeason, expWar: p.warExpSeason
                    };
                    p.yearlyStats.push(yr);
                } else {
                    yr.team = team; // fixes mid-season trade team bug!
                    yr.current = p.current;
                    yr.potential = p.potential;
                    yr.expLevel = p.expLevel;
                    yr.war = p.warSeason;
                    yr.expWar = p.warExpSeason;
                }

                checkHallOfFameMilestone(team, p);
            });
        });
    }

    function checkHallOfFameMilestone(team, p) {
        if (!S.teamHallOfFameMap[team]) {
            S.teamHallOfFameMap[team] = { retiredNumbers: [], hallOfFame: [], mlbAlumni: [] };
        }
        const hof = S.teamHallOfFameMap[team];
        const teamWar = (p.teamWarMap && p.teamWarMap[team] != null) ? p.teamWarMap[team] : (p.warCareer || 0);

        if (teamWar >= 100 && !hof.retiredNumbers.some(x => x.id === p.id)) {
            hof.retiredNumbers.push({
                id: p.id, name: p.name, position: p.position, teamWar, year: S.currentYear, isLegend: !!p.isLegend
            });
            if (team === S.myTeamName) {
                grantGMExp(50, `🥇 [영구결번 지정] ${p.name} 팀 누적 WAR ${teamWar.toFixed(1)} 달성!`);
            } else {
                logMsg(`🥇 <b>[영구결번 지정]</b> [${team}] ${p.name} (팀 누적 WAR ${teamWar.toFixed(1)})`);
            }
        }

        if (teamWar >= 50 && !hof.hallOfFame.some(x => x.id === p.id)) {
            hof.hallOfFame.push({
                id: p.id, name: p.name, position: p.position, teamWar, year: S.currentYear, isLegend: !!p.isLegend
            });
            if (team === S.myTeamName) {
                grantGMExp(25, `🏛️ [명예의 전당 헌액] ${p.name} 팀 누적 WAR ${teamWar.toFixed(1)} 달성!`);
            } else {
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
            autoAssignFirstTierForTeam(t);
        });
        processQuarterlyGrowth(qNum);
        accrueWar();

        // Update team power breakdown (Ability + Veteran EXP bonus)
        S.standings.forEach(t => {
            const pw = calculateTeamPowerBreakdown(S.allTeamRosters[t.name] || []);
            t.powerNum = pw.overallNum;
            t.rawPowerNum = pw.rawOverallNum;
            t.expBonus = pw.expBonusOverall;
            t.avgExpLv = pw.avgExpLevel;
        });

        // Round-robin 4 games per pair (9 * 4 = 36 games per team per quarter)
        for (let i = 0; i < S.standings.length; i++) {
            for (let j = i + 1; j < S.standings.length; j++) {
                const pA = Math.max(1, S.standings[i].powerNum);
                const pB = Math.max(1, S.standings[j].powerNum);
                const a3 = Math.pow(pA, 3);
                const b3 = Math.pow(pB, 3);
                const probA = U.clamp(a3 / (a3 + b3), 0.05, 0.95);

                for (let g = 0; g < 4; g++) {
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

        if (qNum <= 3) {
            S.phase = `TRADE_${qNum}`;
            generateCPUTradeProposals();
            runAIToAITrades(qNum);
            logMsg(`<b>[${qNum}분기 (${qNum * 36}G) 완료]</b> 기량·경험치(노련함)·WAR 및 팀 전력 갱신 완료!`);
            alertPip(`${qNum}분기 (${qNum * 36}G) 완료! 트레이드 검토 가능`);
        } else {
            S.phase = 'PS_READY';
            logMsg(`<b>[4분기 (144G 정규시즌) 완료]</b> 1위: <b>${S.standings[0].name}</b> (${S.standings[0].wins}승 ${S.standings[0].losses}패)! 포스트시즌을 개막하세요.`);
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
            .filter(({ p }) => p.age <= 23 && (p.teamTenure || 1) <= 2 && !p.isForeign)
            .sort(byWar);
        const royItem = rookies[0] || null;

        // Golden Gloves by position (including pitcher split: 선발/불펜)
        const ggPositions = ['선발', '불펜', '포수', '내야수', '외야수'];
        const goldenGloves = ggPositions.map(pos => {
            const best = allTier1.filter(({ p }) => p.position === pos).sort(byWar)[0];
            if (best) best.p.ggWins = (best.p.ggWins || 0) + 1;
            return best ? {
                position: pos,
                name: best.p.name,
                team: best.team,
                war: U.round1(best.p.warSeasonRaw || 0),
                expLevel: best.p.expLevel || 1
            } : null;
        }).filter(Boolean);

        const awardRecord = {
            year: S.currentYear,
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
        if (root.BGM.UI && root.BGM.UI.playChimeSound) root.BGM.UI.playChimeSound();
        if (root.BGM.Net) root.BGM.Net.resetAllReadies();

        if (S.phase === 'PS_READY') {
            const top5Objs = S.standings.slice(0, 5).map(t => ({ name: t.name, powerNum: t.powerNum }));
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
                if (legacy.expBonus > 0) grantGMExp(legacy.expBonus, 'MLB 출신 레거시 노하우 보너스');

                computeSeasonAwards();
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
            rA.push(pB);
            rB.push(pA);
            autoAssignFirstTierForTeam(tA);
            autoAssignFirstTierForTeam(tB);
            logMsg(`🔁 <b>[Q${qNum} 구단간 트레이드]</b> ${tA} <b>${pA.name}</b> ↔ ${tB} <b>${pB.name}</b>`);
        }
    }

    function generateCPUTradeProposals() {
        if (!S.isHost) return;
        S.tradeProposalsMap = {};
        const humanTeams = new Set(S.playersInRoom.length > 0 ? S.playersInRoom.map(p => p.teamName) : [S.myTeamName]);

        humanTeams.forEach(myTeam => {
            const myPool = (S.allTeamRosters[myTeam] || []).filter(isTradeable);
            const proposals = [];
            // Never include other human players' teams in AI trade proposals
            const otherTeams = C.KBO_TEAMS.filter(t => !humanTeams.has(t));

            for (let i = 0; i < 5 && myPool.length > 0; i++) {
                const targetTeam = U.pickRandom(otherTeams);
                const aiPool = (S.allTeamRosters[targetTeam] || []).filter(isTradeable);
                if (aiPool.length === 0) continue;

                const myP = U.pickRandom(myPool);
                const myVal = calculateTradeValue(myP);
                const sortedAI = [...aiPool].sort((a, b) => Math.abs(calculateTradeValue(a) - myVal) - Math.abs(calculateTradeValue(b) - myVal));
                const aiP = sortedAI[0];
                if (!aiP) continue;

                proposals.push({
                    id: U.uid('tr'),
                    fromTeam: targetTeam,
                    give: myP,
                    receive: aiP,
                    giveVal: myVal,
                    receiveVal: calculateTradeValue(aiP),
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
        const iMy = rMy.findIndex(p => p.id === tr.give.id);
        const iAI = rAI.findIndex(p => p.id === tr.receive.id);
        if (iMy === -1 || iAI === -1) {
            tr.status = 'INVALID';
            if (root.BGM.Net) root.BGM.Net.broadcastGameState();
            return;
        }

        const [pOut] = rMy.splice(iMy, 1);
        const [pIn] = rAI.splice(iAI, 1);
        recordTeamChange(pOut, tr.fromTeam, S.currentYear);
        recordTeamChange(pIn, teamName, S.currentYear);
        pOut.tier = 1; pIn.tier = 1;
        rMy.push(pIn); rAI.push(pOut);
        tr.status = 'ACCEPTED';

        autoAssignFirstTierForTeam(teamName);
        autoAssignFirstTierForTeam(tr.fromTeam);
        logMsg(`🤝 <b>[트레이드 성사]</b> ${teamName} <b>${pOut.name}</b> ↔ ${tr.fromTeam} <b>${pIn.name}</b>`);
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

        S.directTradeUsedMap[teamName] = true;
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
        const queue = type === 'fa' ? S.faTurnQueue : S.foreignTurnQueue;
        const maxSign = type === 'fa' ? 3 : 2;
        if (!Array.isArray(queue) || queue.length === 0) {
            if (type === 'fa') buildFaTurnQueue();
            else buildForeignTurnQueue();
        }
        const activeQ = type === 'fa' ? S.faTurnQueue : S.foreignTurnQueue;
        const passed = S.marketPassedMap[type] || {};
        const start = S.marketTurnIdx[type] || 0;
        for (let i = start; i < activeQ.length; i++) {
            const t = activeQ[i];
            const signed = type === 'fa' ? (S.faSignedCountMap[t] || 0) : (S.foreignSignedCountMap[t] || 0);
            if (!passed[t] && signed < maxSign) return t;
        }
        return null;
    }

    function advanceMarketTurn(type) {
        S.marketTurnIdx[type] = (S.marketTurnIdx[type] || 0) + 1;
    }

    function processMarketSign(teamName, marketType, playerId) {
        if (!S.isHost) return;
        const pool = S.marketPool[marketType] || [];
        const idx = pool.findIndex(p => p.id === playerId);
        if (idx === -1) return;

        const roster = S.allTeamRosters[teamName] || [];
        const p = pool[idx];

        if (marketType === 'foreign') {
            if (roster.filter(x => x.isForeign).length >= 2) return;
            S.foreignSignedCountMap[teamName] = (S.foreignSignedCountMap[teamName] || 0) + 1;
            p.contractYears = 1;
        } else {
            if ((S.faSignedCountMap[teamName] || 0) >= 3) return;
            S.faSignedCountMap[teamName] = (S.faSignedCountMap[teamName] || 0) + 1;
            p.isFA = true;
            p.contractYears = p.age >= 33 ? 2 : U.randInt(2, 4);
        }

        pool.splice(idx, 1);
        p.tier = 1;
        recordTeamChange(p, teamName, S.currentYear);
        roster.push(p);
        autoAssignFirstTierForTeam(teamName);
        advanceMarketTurn(marketType);
        logMsg(`✍️ <b>[${marketType === 'foreign' ? '용병' : 'FA'} 영입]</b> ${teamName} → <b>${p.name}</b> (${p.position}, ${p.salary}억)`);
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function processMarketPass(teamName, marketType) {
        if (!S.isHost) return;
        if (!S.marketPassedMap[marketType]) S.marketPassedMap[marketType] = {};
        S.marketPassedMap[marketType][teamName] = true;
        advanceMarketTurn(marketType);
        logMsg(`✋ <b>[${marketType === 'foreign' ? '용병' : 'FA'} 포기]</b> ${teamName} 영입 패스`);
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    // ─── Offseason: Posting / Re-signing / Draft ────────────────
    function prepareOffseason() {
        if (!S.isHost) return;
        if (root.BGM.UI && root.BGM.UI.playChimeSound) root.BGM.UI.playChimeSound();

        S.resignCandidatesMap = {};
        S.postingCandidatesMap = {};

        C.KBO_TEAMS.forEach(team => {
            const roster = S.allTeamRosters[team] || [];
            const posting = [];
            const expiring = [];

            roster.forEach(p => {
                p.age += 1;
                p.teamTenure = (p.teamTenure || 1) + 1;
                p.contractYears = Math.max(0, (Number(p.contractYears) || 1) - 1);

                // Foreign players are released at season end WITH retention rights (보류권)
                if (p.isForeign) {
                    p.contractYears = 0;
                    p.retentionTeam = team;
                    const sal = estimateSalary(p.current, true);
                    const options = [{ label: `보류권 재계약 (1년 ${sal}억)`, years: 1, salary: sal }];
                    expiring.push({ playerId: p.id, name: p.name, position: p.position, age: p.age, current: p.current, potential: p.potential, expLevel: p.expLevel, isForeign: true, options, decided: false });
                    return;
                }

                // MLB posting eligibility
                const eligible = (!p.isForeign && !p.hasMLBBadge && p.current >= 12 &&
                    ((p.isLegend && p.teamTenure >= 5) || (!p.isLegend && p.teamTenure >= 7)));
                if (eligible && Math.random() < 0.35) {
                    posting.push({ ...p });
                }

                if (p.contractYears <= 0) {
                    const sal = estimateSalary(p.current, p.isForeign);
                    const longYears = p.age >= 33 ? 2 : 3;
                    const options = [
                        { label: `1년 ${sal}억`, years: 1, salary: sal },
                        { label: `${longYears}년 총${longYears * Math.max(1, sal)}억 (연 ${sal}억)`, years: longYears, salary: sal }
                    ];
                    expiring.push({ playerId: p.id, name: p.name, position: p.position, age: p.age, current: p.current, potential: p.potential, expLevel: p.expLevel, options, decided: false });
                }
            });

            S.postingCandidatesMap[team] = posting;
            S.resignCandidatesMap[team] = expiring;

            // AI teams auto-resign key players
            const isHuman = S.playersInRoom.some(h => h.teamName === team);
            if (!isHuman) {
                expiring.forEach(cand => {
                    const p = roster.find(x => x.id === cand.playerId);
                    if (p && (p.current >= 6 || U.getEffectiveRating(p) >= 7.5)) {
                        p.salary = cand.options[0].salary;
                        p.contractYears = cand.options[0].years;
                        cand.decided = true;
                    }
                });
            }
        });

        // Generate Draft Pool (top prospects + legends!)
        S.draftPool = [];
        const legacy = getTeamLegacyBonuses(S.myTeamName);
        for (let i = 0; i < 18; i++) {
            const isLeg = Math.random() < (0.14 + legacy.legendBonusChance);
            const pos = U.pickRandom(C.POSITIONS);
            const legObj = isLeg ? U.pickRandom(C.LEGEND_NAMES) : null;
            const age = U.randInt(19, 22);
            const curr = isLeg ? U.randInt(3, 5) : U.randInt(2, 3);
            const pot = isLeg ? U.randInt(11, 14) : U.randInt(6, 12);
            const p = createPlayer(legObj ? legObj.pos : pos, age, curr, pot, false, false, isLeg, legObj ? legObj.name : '', '');
            p.salary = 1;
            p.contractYears = 3;
            attachScoutingRange(p);
            S.draftPool.push(p);
        }

        S.phase = 'OFFSEASON';
        logMsg(`<b>[${S.currentYear} 오프시즌 진입]</b> 선수 나이 +1세, 계약 -1년 처리 및 재계약/드래프트 풀 생성 완료!`);
        alertPip('오프시즌 진입 — 재계약 및 드래프트 진행');
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function processPostingDecision(teamName, playerId, accept) {
        if (!S.isHost) return;
        const cands = S.postingCandidatesMap[teamName] || [];
        const idx = cands.findIndex(x => x.id === playerId);
        if (idx === -1) return;
        cands.splice(idx, 1);

        const roster = S.allTeamRosters[teamName] || [];
        const pIdx = roster.findIndex(x => x.id === playerId);
        if (pIdx === -1) return;

        if (accept) {
            const [p] = roster.splice(pIdx, 1);
            p.hasMLBBadge = true;
            p.mlbClub = U.pickRandom(C.MLB_CLUBS);
            p.postedMLBYears = U.randInt(2, 4);
            grantPlayerExp(p, 180);
            if (!Array.isArray(S.postedPlayersMap[teamName])) S.postedPlayersMap[teamName] = [];
            S.postedPlayersMap[teamName].push(p);
            if (!S.teamHallOfFameMap[teamName]) S.teamHallOfFameMap[teamName] = { retiredNumbers: [], hallOfFame: [], mlbAlumni: [] };
            S.teamHallOfFameMap[teamName].mlbAlumni.push({ id: p.id, name: p.name, position: p.position, club: p.mlbClub, year: S.currentYear });
            logMsg(`✈️ <b>[MLB 포스팅 승인]</b> ${teamName} <b>${p.name}</b> → ${p.mlbClub} 진출! (+180 EXP)`);
        } else {
            logMsg(`🙅 <b>[MLB 포스팅 거절]</b> ${teamName} ${roster[pIdx].name} 잔류 결정`);
        }
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function processResignAction(teamName, playerId, optionIdx, accept) {
        if (!S.isHost) return;
        const list = S.resignCandidatesMap[teamName] || [];
        const cand = list.find(c => c.playerId === playerId);
        if (!cand || cand.decided) return;
        const roster = S.allTeamRosters[teamName] || [];
        const p = roster.find(x => x.id === playerId);
        cand.decided = true;

        if (accept && p && cand.options[optionIdx]) {
            const opt = cand.options[optionIdx];
            p.salary = opt.salary;
            p.contractYears = opt.years;
            p.lastChangeReason = `📝 재계약 (${opt.label})`;
            logMsg(`📝 <b>[재계약 완료]</b> ${teamName} <b>${p.name}</b> (${opt.label})`);
        } else if (p) {
            p.contractYears = 0;
            if (p.isForeign) {
                p.retentionTeam = teamName;
                S.marketPool.foreign.push(p);
                logMsg(`🌍 <b>[용병 보류권 해제]</b> ${teamName} ${p.name} (보류권 보유)`);
            } else {
                p.isFA = true;
                p.faMarketYears = 1;
                S.marketPool.fa.push(p);
                if (teamName === S.myTeamName) {
                    const faExp = Math.max(8, Math.round((Number(p.current) || 5) * 2.5 + (p.isLegend ? 8 : 0)));
                    grantGMExp(faExp, `대형 FA 보상 경험치 (${p.name}, ${U.valToGrade(p.current)})`);
                }
                logMsg(`👋 <b>[FA 이적 시장 진출]</b> ${teamName} ${p.name}`);
            }
        }
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function getCurrentDraftTurnTeam() {
        const order = [...S.standings].reverse().map(t => t.name).filter(t => S.playersInRoom.some(h => h.teamName === t));
        const active = order.length > 0 ? order : [S.myTeamName];
        for (const t of active) {
            if (!S.draftPassedMap[t] && (S.draftPicksCountMap[t] || 0) < 5) return t;
        }
        return null;
    }

    function processDraftPick(teamName, playerId) {
        if (!S.isHost) return;
        if ((S.draftPicksCountMap[teamName] || 0) >= 5) return;
        const idx = S.draftPool.findIndex(p => p.id === playerId);
        if (idx === -1) return;
        const [p] = S.draftPool.splice(idx, 1);
        p.tier = 2;
        recordTeamChange(p, teamName, S.currentYear);
        S.allTeamRosters[teamName].push(p);
        S.draftPicksCountMap[teamName] = (S.draftPicksCountMap[teamName] || 0) + 1;
        logMsg(`🎯 <b>[신인 지명]</b> ${teamName} → <b>${p.name}</b> (${p.position}, 잠재 ${U.valToGrade(p.potential)})`);
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function processDraftPass(teamName) {
        if (!S.isHost) return;
        S.draftPassedMap[teamName] = true;
        logMsg(`✋ <b>[드래프트 패스]</b> ${teamName}`);
        if (root.BGM.Net) root.BGM.Net.broadcastGameState();
    }

    function startNextSeason() {
        if (!S.isHost) return;
        if (root.BGM.Net) root.BGM.Net.resetAllReadies();

        C.KBO_TEAMS.forEach(team => {
            S.teamLastSeasonCapPenaltyMap[team] = S.teamDeadCapMap[team] || 0;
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
        S.phase = 'Q1_READY';
        S.tradeProposalsMap = {};
        S.resignCandidatesMap = {};
        S.foreignDraftOrder = [...C.KBO_TEAMS].sort(() => Math.random() - 0.5);
        S.marketPassedMap = { foreign: {}, fa: {} };
        S.marketTurnIdx = { foreign: 0, fa: 0 };

        // Retire FAs older than 2 years in market
        // FA Market aging: Year 2 (-20%), Year 3 (-30% or 50% retire), Year 4+ retire
        const activeFA = [];
        const retiredFA = [];
        const discountedFA = [];
        (S.marketPool.fa || []).forEach(p => {
            p.faMarketYears = (p.faMarketYears || 1) + 1;
            if (p.faMarketYears > 3) {
                retiredFA.push(p);
            } else if (p.faMarketYears === 3) {
                if (Math.random() < 0.5) {
                    retiredFA.push(p);
                } else {
                    const oldSal = Number(p.salary) || 1;
                    p.salary = Math.max(1, Math.floor(oldSal * 0.7));
                    p.lastChangeReason = `🏷️ FA 3년차 할인 (${oldSal}억 → ${p.salary}억)`;
                    discountedFA.push(`${p.name}(3년차 ${oldSal}→${p.salary}억)`);
                    activeFA.push(p);
                }
            } else {
                if (p.faMarketYears === 2 && !p.faDiscounted) {
                    const oldSal = Number(p.salary) || 1;
                    p.salary = Math.max(1, Math.floor(oldSal * 0.8));
                    p.faDiscounted = true;
                    p.lastChangeReason = `🏷️ FA 2년차 할인 (${oldSal}억 → ${p.salary}억)`;
                    discountedFA.push(`${p.name}(2년차 ${oldSal}→${p.salary}억)`);
                }
                activeFA.push(p);
            }
        });
        S.marketPool.fa = activeFA;
        if (discountedFA.length > 0) {
            logMsg(`🏷️ <b>[FA 미계약 할인]</b> ${discountedFA.join(', ')}`);
        }
        if (retiredFA.length > 0) {
            logMsg(`👋 <b>[FA 미계약 은퇴]</b> ${retiredFA.map(x => x.name).join(', ')} (${retiredFA.length}명)`);
        }

        generateMarketPool();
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
        const m = [...(S.marketPool.foreign || []), ...(S.marketPool.fa || []), ...(S.draftPool || [])].find(x => x.id === id);
        return m ? { player: m, team: '' } : null;
    }

    root.BGM.Engine = {
        logMsg,
        alertPip,
        getMyRoster,
        getMyTotalSalary,
        getTeamLegacyBonuses,
        getEffectiveCap,
        spendFaTokenForCap,
        signMultiYearExtension,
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
        prepareOffseason,
        processPostingDecision,
        processResignAction,
        getCurrentDraftTurnTeam,
        processDraftPick,
        processDraftPass,
        startNextSeason,
        enforcePlayerCap,
        autoFillMissingPlayers,
        findPlayerById
    };
})(window);
