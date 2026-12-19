/* KBO GM Simulator v1.0 - Game Constants & Balance Tables */
(function (root) {
    const SUB_GRADES = ['F', 'D-', 'D', 'D+', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+', 'S', 'S+'];
    const POSITIONS = ['선발', '불펜', '포수', '내야수', '외야수'];

    const POS_WEIGHTS = {
        '선발': 0.30,
        '불펜': 0.20,
        '내야수': 0.25,
        '외야수': 0.17,
        '포수': 0.08
    };

    const GRADE_COLORS = {
        'S+': '#800020', 'S': '#991b1b',
        'A+': '#b91c1c', 'A': '#c2410c', 'A-': '#d97706',
        'B+': '#1d4ed8', 'B': '#2563eb', 'B-': '#3b82f6',
        'C+': '#15803d', 'C': '#16a34a', 'C-': '#22c55e',
        'D+': '#0f766e', 'D': '#0d9488', 'D-': '#14b8a6',
        'F': '#64748b', '?': '#64748b'
    };

    /**
     * 경험치(EXP) & 노련함 보정 테이블 (Lv.1 ~ Lv.10)
     * - 순수 능력치(current) 범위: 1(F) ~ 15(S+) [폭 14.0]
     * - 최대 노련함 보정(Lv.10): +2.00 [전체 비중의 약 12~18%]
     * -> 경험치 레벨이 높을수록 노련함으로 능력치 저하를 커버하지만, 능력치 비중이 항상 훨씬 큼!
     */
    const EXP_LEVELS = [
        { level: 1,  minExp: 0,    bonus: 0.00, title: '루키',       tier: 'low'   },
        { level: 2,  minExp: 60,   bonus: 0.15, title: '신예',       tier: 'low'   },
        { level: 3,  minExp: 140,  bonus: 0.30, title: '유망주',     tier: 'low'   },
        { level: 4,  minExp: 240,  bonus: 0.48, title: '1군급',      tier: 'mid'   },
        { level: 5,  minExp: 370,  bonus: 0.68, title: '주전급',     tier: 'mid'   },
        { level: 6,  minExp: 530,  bonus: 0.90, title: '중견',       tier: 'mid'   },
        { level: 7,  minExp: 730,  bonus: 1.15, title: '베테랑',     tier: 'high'  },
        { level: 8,  minExp: 980,  bonus: 1.42, title: '노장',       tier: 'high'  },
        { level: 9,  minExp: 1280, bonus: 1.70, title: '백전노장',   tier: 'elite' },
        { level: 10, minExp: 1650, bonus: 2.00, title: '전설의 노련', tier: 'elite' }
    ];

    const ENTRY_SLOT_DEFS = [
        // 선발 (6)
        { id: 'SP1', group: '선발', role: '주전', name: '1선발', pos: '선발', weight: 0.25 },
        { id: 'SP2', group: '선발', role: '주전', name: '2선발', pos: '선발', weight: 0.22 },
        { id: 'SP3', group: '선발', role: '주전', name: '3선발', pos: '선발', weight: 0.19 },
        { id: 'SP4', group: '선발', role: '주전', name: '4선발', pos: '선발', weight: 0.15 },
        { id: 'SP5', group: '선발', role: '주전', name: '5선발', pos: '선발', weight: 0.11 },
        { id: 'SP_BACKUP', group: '선발', role: '후보', name: '선발후보', pos: '선발', weight: 0.08 },
        // 불펜 (6)
        { id: 'CL', group: '불펜', role: '주전', name: '마무리', pos: '불펜', weight: 0.30 },
        { id: 'RP1', group: '불펜', role: '주전', name: '불펜1', pos: '불펜', weight: 0.18 },
        { id: 'RP2', group: '불펜', role: '주전', name: '불펜2', pos: '불펜', weight: 0.16 },
        { id: 'RP3', group: '불펜', role: '주전', name: '불펜3', pos: '불펜', weight: 0.14 },
        { id: 'RP4', group: '불펜', role: '후보', name: '불펜4', pos: '불펜', weight: 0.12 },
        { id: 'LR', group: '불펜', role: '후보', name: '롱릴리프', pos: '투수', weight: 0.10 },
        // 포수 (2)
        { id: 'C_MAIN', group: '포수', role: '주전', name: '주전포수', pos: '포수', weight: 0.70 },
        { id: 'C_BACKUP', group: '포수', role: '후보', name: '후보포수', pos: '포수', weight: 0.30 },
        // 내야수 (5)
        { id: 'IF1', group: '내야수', role: '주전', name: '주전내야1', pos: '내야수', weight: 0.22 },
        { id: 'IF2', group: '내야수', role: '주전', name: '주전내야2', pos: '내야수', weight: 0.20 },
        { id: 'IF3', group: '내야수', role: '주전', name: '주전내야3', pos: '내야수', weight: 0.18 },
        { id: 'IF4', group: '내야수', role: '주전', name: '주전내야4', pos: '내야수', weight: 0.16 },
        { id: 'IF_BACKUP', group: '내야수', role: '후보', name: '후보내야', pos: '내야수', weight: 0.12 },
        // 외야수 (4)
        { id: 'OF1', group: '외야수', role: '주전', name: '주전외야1', pos: '외야수', weight: 0.30 },
        { id: 'OF2', group: '외야수', role: '주전', name: '주전외야2', pos: '외야수', weight: 0.26 },
        { id: 'OF3', group: '외야수', role: '주전', name: '주전외야3', pos: '외야수', weight: 0.22 },
        { id: 'OF_BACKUP', group: '외야수', role: '후보', name: '후보외야', pos: '외야수', weight: 0.12 },
        // 지명타자 (1)
        { id: 'DH', group: '지명타자', role: '주전', name: '지명타자(DH)', pos: '타자', weight: 0.12 }
    ];

    const TEAM_MARKET_SIZES = {
        "삼성 라이온즈": { size: "대형", baseCap: 120, minPw: 5.8, maxPw: 7.2 },
        "kt 위즈":       { size: "중형", baseCap: 110, minPw: 5.8, maxPw: 7.2 },
        "LG 트윈스":     { size: "대형", baseCap: 120, minPw: 5.6, maxPw: 7.0 },
        "KIA 타이거즈":  { size: "대형", baseCap: 115, minPw: 5.6, maxPw: 7.0 },
        "두산 베어스":   { size: "중형", baseCap: 110, minPw: 5.6, maxPw: 7.0 },
        "SSG 랜더스":    { size: "대형", baseCap: 115, minPw: 5.4, maxPw: 6.8 },
        "한화 이글스":   { size: "대형", baseCap: 115, minPw: 5.4, maxPw: 6.8 },
        "롯데 자이언츠": { size: "중형", baseCap: 110, minPw: 5.4, maxPw: 6.8 },
        "NC 다이노스":   { size: "중형", baseCap: 100, minPw: 5.4, maxPw: 6.8 },
        "키움 히어로즈": { size: "소형", baseCap: 90,  minPw: 5.2, maxPw: 6.5 }
    };

    const KBO_TEAMS = Object.keys(TEAM_MARKET_SIZES);

    const MARKET_SALARY_TABLE = {
        15: 18.0, 14: 15.0, 13: 12.0, 12: 10.0, 11: 8.0,
        10: 6.0,   9: 5.0,   8: 4.0,   7: 3.5,  6: 2.5,
        5: 2.0,    4: 1.0,   3: 1.0,   2: 1.0,  1: 1.0
    };

    const LEGEND_NAMES = [
        { name: "김도영", pos: "내야수" }, { name: "원태인", pos: "선발" }, { name: "구자욱", pos: "외야수" }, { name: "노시환", pos: "내야수" },
        { name: "문동주", pos: "선발" }, { name: "곽빈", pos: "선발" }, { name: "양의지", pos: "포수" }, { name: "최정", pos: "내야수" },
        { name: "박성한", pos: "내야수" }, { name: "강백호", pos: "내야수" }, { name: "고영표", pos: "선발" }, { name: "박영현", pos: "불펜" },
        { name: "홍창기", pos: "외야수" }, { name: "문보경", pos: "내야수" }, { name: "박해민", pos: "외야수" }, { name: "오지환", pos: "내야수" },
        { name: "김택연", pos: "불펜" }, { name: "손아섭", pos: "외야수" }, { name: "박건우", pos: "외야수" }, { name: "박민우", pos: "내야수" },
        { name: "김주원", pos: "내야수" }, { name: "전준우", pos: "외야수" }, { name: "윤동희", pos: "외야수" }, { name: "정해영", pos: "불펜" },
        { name: "나성범", pos: "외야수" }, { name: "송성문", pos: "내야수" }, { name: "안우진", pos: "선발" }, { name: "김혜성", pos: "내야수" },
        { name: "이정후", pos: "외야수" }, { name: "황준서", pos: "선발" }, { name: "이승엽", pos: "내야수" }, { name: "이종범", pos: "내야수" },
        { name: "선동열", pos: "불펜" }, { name: "최동원", pos: "선발" }, { name: "류현진", pos: "선발" }, { name: "김광현", pos: "선발" },
        { name: "양현종", pos: "선발" }, { name: "오승환", pos: "불펜" }, { name: "이대호", pos: "내야수" }, { name: "최형우", pos: "외야수" },
        { name: "김현수", pos: "외야수" }, { name: "박병호", pos: "내야수" }, { name: "박용택", pos: "외야수" }, { name: "정근우", pos: "내야수" },
        { name: "이병규", pos: "외야수" }, { name: "정민태", pos: "선발" }, { name: "송진우", pos: "선발" }, { name: "임창용", pos: "불펜" },
        { name: "김태균", pos: "내야수" }, { name: "양준혁", pos: "외야수" }, { name: "강민호", pos: "포수" }, { name: "박경완", pos: "포수" },
        { name: "조인성", pos: "포수" }, { name: "배영수", pos: "선발" }, { name: "장종훈", pos: "내야수" }
    ];

    const MLB_CLUBS = [
        "LA 다저스", "샌디에이고 파드리스", "샌프란시스코 자이언츠", "뉴욕 양키스",
        "뉴욕 메츠", "텍사스 레인저스", "보스턴 레드삭스", "시카고 컵스",
        "시애틀 매리너스", "필라델피아 필리스", "애틀랜타 브레이브스", "토론토 블루제이스"
    ];

    const KOR_LAST_NAMES = ["김", "이", "박", "최", "정", "강", "조", "윤", "장", "임", "한", "오", "서", "신", "권", "황", "안", "송", "류", "홍", "전", "고", "문", "양", "손", "배", "백", "허", "남", "심"];
    const KOR_FIRST_NAMES = ["민준", "서준", "도윤", "예준", "시우", "하준", "주원", "지호", "현우", "준서", "건우", "우진", "현준", "성민", "태현", "민재", "지훈", "승현", "동현", "진우", "유찬", "재윤", "태양", "은우", "영훈", "수현", "정우", "선우"];
    const FOREIGN_LAST = ["존슨", "스미스", "위즈", "가르시아", "실바", "페레즈", "밀러", "디아즈", "마르티네스", "테일러", "앤더슨", "토마스", "잭슨", "화이트", "해리스", "마틴", "톰슨", "로페즈"];
    const FOREIGN_FIRST = ["잭", "라이언", "카를로스", "마이크", "다니엘", "로버트", "케빈", "브룩스", "타일러", "에단", "오스틴", "브랜든", "코디", "드류", "루이스", "알렉스", "네이선"];

    const ROUND_NAMES = {
        WC: '와일드카드 결정전',
        SEMI: '준플레이오프',
        PO: '플레이오프',
        KS: '한국시리즈'
    };

    const LIFECYCLE_LABELS = {
        WIN_NOW: '🏆 윈나우',
        REBUILD: '🔨 리빌딩',
        BALANCED: '⚖️ 균형'
    };

    const HELP_TEXT = {
        exp: {
            title: '⭐ 경험치(EXP) & 노련함 시스템',
            body: `
                <p><b>능력치(current)와 완전히 별개로 쌓이는 경기 경험치입니다.</b></p>
                <ul style="margin:8px 0 0 18px; line-height:1.7;">
                    <li><b>경험치 획득</b>: 매 분기 1군 주전(+28~42), 후보(+18~26), 예비(+10~16), 2군(+6~12), 포스트시즌 출전 시 추가 획득</li>
                    <li><b>노련함 보정</b>: Lv.1(+0.00) ~ <b>Lv.10(+2.00)</b>까지 실효 기량에 가산</li>
                    <li><b>밸런스 원칙</b>: 능력치 범위(1~15, 폭 14)가 노련함 최대(+2.00)보다 훨씬 커서 <b>능력치 비중이 약 80~85%</b>를 차지합니다.</li>
                    <li><b>적용 범위</b>: 팀 실효 전력, 경기 승률, 시즌/통산 WAR에 모두 반영되며 WAR 표에서 <b>능력치 기여(파랑) vs 노련함 기여(주황)</b>로 분리해 볼 수 있습니다.</li>
                </ul>`
        },
        war: {
            title: '📊 WAR(대체선수 대비 승리기여도) 보는 법',
            body: `
                <ul style="margin:0 0 0 18px; line-height:1.7;">
                    <li>실제 <b>라인업 슬롯(주전/후보/DH/롱릴리프)</b> 비중을 기준으로 매 분기 누적됩니다.</li>
                    <li>기존의 반올림 오차 누적을 제거하고 내부적으로 소수점 정밀 값(<code>Raw</code>)으로 합산합니다.</li>
                    <li><b>파란 막대</b>는 순수 능력치 WAR, <b>주황 막대</b>는 경험치(노련함) 보너스 WAR입니다.</li>
                    <li><b>명예의 전당</b>: 팀 누적 WAR 50+ / <b>영구결번</b>: 팀 누적 WAR 100+</li>
                </ul>`
        }
    };

    root.BGM = root.BGM || {};
    root.BGM.C = {
        VERSION: '1.0.0',
        SUB_GRADES,
        POSITIONS,
        POS_WEIGHTS,
        GRADE_COLORS,
        EXP_LEVELS,
        ENTRY_SLOT_DEFS,
        TEAM_MARKET_SIZES,
        KBO_TEAMS,
        MARKET_SALARY_TABLE,
        LEGEND_NAMES,
        MLB_CLUBS,
        KOR_LAST_NAMES,
        KOR_FIRST_NAMES,
        FOREIGN_LAST,
        FOREIGN_FIRST,
        ROUND_NAMES,
        LIFECYCLE_LABELS,
        HELP_TEXT,
        MAX_PLAYERS_CAP: 500
    };
})(window);
