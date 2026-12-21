/*
 * 게임 밸런스 조절표
 * 자주 바꾸는 시뮬레이션 수치는 이 파일에서 먼저 조정합니다.
 * 기능 구현은 engine.js, 화면 표시는 ui-render.js에 있습니다.
 */
(function (root) {
    root.BGM = root.BGM || {};
    root.BGM.Rules = Object.freeze({
        WAR: Object.freeze({
            scale: 4.0,                 // 분기별 능력치·노련함 WAR 배율. 낮출수록 WAR가 작아집니다.
            scaleVersion: 3,            // 세이브의 WAR 조정 완료 버전
            migrationFactors: Object.freeze({
                1: 2 / 3,                // 4.5 배율 세이브 -> 3.0 배율
                2: 4 / 3                 // 3.0 배율 세이브 -> 4.0 배율
            }),
            teamMinPlayerWar: 5,        // 팀 통산 그래프에 포함할 선수별 최소 WAR
            teamContributorLimit: 40    // 구단별 그래프에 표시할 선수 수
        }),
        GROWTH: Object.freeze({
            capRoomBonusAtFullCap: 0.03, // 샐러리캡 한도만큼 여유가 있을 때의 최대 보너스
            capRoomBonusMax: 0.03        // 성장 확률식에 더하는 보너스 상한
        }),
        POSTING: Object.freeze({
            minimumRating: 13,              // A+ 이상
            maxRemainingContractYears: 5,
            baseChance: 0.25,
            chancePerRatingAboveMinimum: 0.07,
            maxChance: 0.60
        }),
        HOMEGROWN: Object.freeze({
            minimumTeamTenure: 12 // 성골로 인정받는 최소 구단 근속 연수
        })
    });
})(window);
