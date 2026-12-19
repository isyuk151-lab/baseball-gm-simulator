/* KBO GM Simulator v2.0 - Centralized Economy & Salary Rules (Easy to Patch) */
(function (root) {
    /**
     * All salary & contract balance numbers live in this single file.
     * Index key = player current grade value (1=F .. 15=S+).
     */
    const ECONOMY = {
        BASE_SALARY_BY_GRADE: {
            1: 1.0,  // F
            2: 1.0,  // D-
            3: 1.0,  // D
            4: 1.0,  // D+
            5: 2.0,  // C-
            6: 2.5,  // C
            7: 3.5,  // C+
            8: 4.0,  // B-
            9: 5.0,  // B
            10: 6.0, // B+
            11: 8.0, // A-
            12: 10.0,// A
            13: 12.0,// A+
            14: 15.0,// S
            15: 18.0 // S+
        },

        FOREIGN: {
            SALARY_MULT: 0.65,   // 용병 기본 할인율 (더 저렴하게)
            MAX_SALARY: 10,      // 용병 연봉 하드 상한 (억)
            INITIAL_MAX_SALARY: 7, // 초기/시장 용병 최대 연봉 (억)
            DEFAULT_YEARS: 1
        },

        CONTRACT_BY_AGE: {
            ROOKIE_MAX_AGE: 24,  // 이하: 3년 계약
            ROOKIE_YEARS: 3,
            ROOKIE_CHEAP_MAX_GRADE: 6, // C 이하 1억
            PRIME_MAX_AGE: 32,   // 이하: 2년 계약
            PRIME_YEARS: 2,
            VET_YEARS: 1         // 33세 이상: 1년 계약
        },

        MULTI_YEAR_EXT: {
            MIN_YEARS: 2,
            MAX_YEARS: 4,
            PREMIUM_RATE: 0.25   // 비FA 다년계약 연봉 프리미엄 +25%
        },

        FA_MARKET: {
            YEAR2_DISCOUNT: 0.8, // 2년차 20% 할인
            YEAR3_DISCOUNT: 0.7, // 3년차 추가 30% 할인
            YEAR3_RETIRE_PROB: 0.5
        },

        // Real 2026-2027 FA contracts (game-balanced)
        REAL_FA_OVERRIDES: {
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
        }
    };

    function estimateSalary(curr, isForeign, isInitialOrMarket = false) {
        const g = Math.max(1, Math.min(15, Math.round(Number(curr) || 1)));
        const base = ECONOMY.BASE_SALARY_BY_GRADE[g] || 1;
        if (isForeign) {
            const raw = g <= 4 ? 1 : Math.max(1, Math.round(base * ECONOMY.FOREIGN.SALARY_MULT));
            const cap = isInitialOrMarket ? ECONOMY.FOREIGN.INITIAL_MAX_SALARY : ECONOMY.FOREIGN.MAX_SALARY;
            return Math.min(cap, raw);
        }
        return g <= 4 ? 1 : Math.max(1, Math.round(base));
    }

    function getInitialContract(name, age, curr, isForeign) {
        if (isForeign) {
            return {
                years: ECONOMY.FOREIGN.DEFAULT_YEARS,
                salary: estimateSalary(curr, true, true),
                isFA: false
            };
        }
        const override = ECONOMY.REAL_FA_OVERRIDES[name];
        if (override) {
            return { years: override.years, salary: override.salary, isFA: true };
        }
        const rules = ECONOMY.CONTRACT_BY_AGE;
        if (age <= rules.ROOKIE_MAX_AGE) {
            return {
                years: rules.ROOKIE_YEARS,
                salary: curr <= rules.ROOKIE_CHEAP_MAX_GRADE ? 1 : estimateSalary(curr, false),
                isFA: false
            };
        }
        if (age <= rules.PRIME_MAX_AGE) {
            return { years: rules.PRIME_YEARS, salary: estimateSalary(curr, false), isFA: false };
        }
        return { years: rules.VET_YEARS, salary: estimateSalary(curr, false), isFA: false };
    }

    function getMultiYearExtensionOffer(currentSalary, curr) {
        const base = estimateSalary(curr, false);
        const premium = Math.max(1, Math.round(base * ECONOMY.MULTI_YEAR_EXT.PREMIUM_RATE));
        return Math.max((Number(currentSalary) || 1) + 1, base + premium);
    }

    root.BGM = root.BGM || {};
    root.BGM.Economy = {
        RULES: ECONOMY,
        estimateSalary,
        getInitialContract,
        getMultiYearExtensionOffer
    };
})(window);
