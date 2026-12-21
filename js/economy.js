/* KBO GM Simulator v3.0 - Centralized Economy & Salary Rules */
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
            5: 1.5,  // C-
            6: 2.0,  // C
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
            SLOTS: 3,            // 구단별 외국인 선수 보유 슬롯
            SALARY_MULT: 0.70,   // 용병 기본 할인율
            MAX_SALARY: 11,      // 용병 연봉 하드 상한 (억)
            INITIAL_MAX_SALARY: 8, // 초기/시장 용병 최대 연봉 (억)
            DEFAULT_YEARS: 1
        },

        CONTRACT_BY_AGE: {
            RESIGN_DEMAND_MULTIPLIER: 1.20, // 만료 선수 재계약 기본 요구 연봉 +20%
            ROOKIE_7_MAX_AGE: 22,
            ROOKIE_6_MAX_AGE: 24,
            ROOKIE_4_MAX_AGE: 27,
            ROOKIE_3_MAX_AGE: 29,
            ROOKIE_CHEAP_MAX_GRADE: 6, // C 이하 1억
            PRIME_MAX_AGE: 32,   // 이하: 2년 계약
            PRIME_YEARS: 2,
            VET_YEARS: 1         // 33세 이상: 1년 계약
        },

        ROOKIE_SALARY: {
            FIRST_RAISE_RATE: 0.15,        // 일반 신인계약 중반부터 적용하는 기본 비율
            YEARLY_RATE_STEP: 0.125,       // 일반 신인계약 연차별 목표 비율 상승폭
            MAX_MARKET_SALARY_RATE: 0.65,  // 일반 신인계약의 시장가 비율 상한
            SEVEN_YEAR_START_RATE: 0.60,   // 7년 계약 시작 보수는 일반 시장가의 60%
            SEVEN_YEAR_YEARLY_STEP: 0.02,  // 7년 계약 연차별 목표 비율 상승폭
            SEVEN_YEAR_MAX_RATE: 0.70,     // 7년 계약 보수는 일반 시장가의 최대 70%
            WAR_ADJUSTMENT_PER_POINT: 0.07, // 전년 대비 WAR 1 차이마다 연봉 7% 조정
            MAX_WAR_ADJUSTMENT: 0.20       // WAR 변화에 따른 연봉 조정은 최대 ±20%
        },

        MULTI_YEAR_EXT: {
            MIN_YEARS: 2,
            MAX_YEARS: 4,
            PREMIUM_RATE: 0.25   // 비FA 다년계약 연봉 프리미엄 +25%
        },

        FA_MARKET: {
            DEMAND_PREMIUM: 1.35, // 일반 연봉 기준 FA 요구액 +35%
            SEVEN_YEAR_ROOKIE_DEMAND_PREMIUM: 1.30, // 7년 신인계약 만료 선수는 +30%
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

    function estimateSalaryAtRating(rating) {
        const value = Math.max(1, Math.min(15, Number(rating) || 1));
        const lowGrade = Math.floor(value);
        const highGrade = Math.min(15, Math.ceil(value));
        const lowSalary = ECONOMY.BASE_SALARY_BY_GRADE[lowGrade] || 1;
        const highSalary = ECONOMY.BASE_SALARY_BY_GRADE[highGrade] || lowSalary;
        return lowSalary + (highSalary - lowSalary) * (value - lowGrade);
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
        if (age <= rules.ROOKIE_7_MAX_AGE) {
            const rookieRate = ECONOMY.ROOKIE_SALARY.SEVEN_YEAR_START_RATE;
            return {
                years: 7,
                salary: Math.max(1, Math.round(estimateSalary(curr, false) * rookieRate * 2) / 2),
                isFA: false,
                isRookie: true
            };
        }
        if (age <= rules.ROOKIE_6_MAX_AGE) {
            return { years: 6, salary: curr <= rules.ROOKIE_CHEAP_MAX_GRADE ? 1 : estimateSalary(curr, false), isFA: false, isRookie: true };
        }
        if (age <= rules.ROOKIE_4_MAX_AGE) {
            return { years: 4, salary: estimateSalary(curr, false), isFA: false, isRookie: true };
        }
        if (age <= rules.ROOKIE_3_MAX_AGE) {
            return { years: 3, salary: estimateSalary(curr, false), isFA: false, isRookie: true };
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
        estimateSalaryAtRating,
        getInitialContract,
        getMultiYearExtensionOffer
    };
})(window);
