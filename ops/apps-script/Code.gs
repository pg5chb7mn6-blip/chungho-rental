/**
 * 청호렌탈 상담 접수 — Google Apps Script 웹앱 v2 (2026-12-13)
 *
 * 홈페이지(index.html) 상담 신청을 받아
 *   ① 구글 시트에 기록 ② 담당자에게 알림 메일 ③ 이메일을 남긴 고객에게 자동 회신 메일(견적 요약 + 질문 관련 안내)
 * 을 처리한다. 적용 방법은 ops/자동응답-설정.md 를 본다.
 *
 * - config·faq 구간은 tools/build_faq.py 가 ops/site.config.json·ops/faq.json 으로 다시 쓴다. 직접 고치지 말 것.
 * - 고객이 보낸 내용(메모·견적 문구)은 그대로 믿지 않는다. 자동 회신에는 메모를 되돌려 싣지 않고,
 *   견적 줄은 홈페이지 견적 형식에 맞는 줄만 싣는다(이 주소를 남의 이메일로 스팸 보내는 데 쓰지 못하게).
 * - 같은 번호 반복·과다 접수·숨은 칸 입력(봇)은 거른다. 그래도 진짜 문의를 놓치지 않도록, 애매하면 기록·알림은 하고 자동 회신만 막는다.
 */

/* config:begin */
var CONFIG = {
  "ADMIN_TO": "12181640@chungho.com",
  "SENDER_NAME": "청호나이스 렌탈 상담",
  "REPLY_TO": "12181640@chungho.com",
  "SITE": "https://www.niceeng-rental.co.kr",
  "PHONE": "010-8717-5749",
  "KAKAO": "https://open.kakao.com/o/suMB3nEh",
  "BIZ_LINE": "나이스엔지니어링(주) · 청호나이스 제품 판매점(대리점) · 대표 강응구 · 사업자등록번호 433-81-01168"
};
/* config:end */

var LIMIT = {
  PER_PHONE_10MIN: 3,        // 같은 번호 10분에 3건 넘으면 조용히 무시
  ALL_10MIN: 30,             // 전체 10분에 30건 넘으면 '확인필요' 표시(자동 회신 중지)
  AUTO_REPLY_PER_DAY: 40,    // 하루 자동 회신 상한 (개인 Gmail 발송 한도 보호)
  MIN_FILL_MS: 2500,         // 페이지를 연 뒤 이보다 빨리 보내면 '확인필요'
  BODY_MAX: 20000            // 요청 본문 최대 길이
};
var SHEET_TITLE = '청호렌탈 상담 접수';
var SHEET_NAME = '상담접수';
var HEAD = ['접수시각', '이름', '연락처', '이메일', '고객유형', '상황', '연락희망', '남긴 말', '견적', '요금표',
            '광고수신동의', '개인정보동의', '동의버전', '유입페이지', '자동회신', '확인필요', '처리상태', '담당자 메모'];

/* faq:begin */
var FAQ = [
{
"id": "fee",
"q": "렌탈료는 얼마인가요?",
"a": "제품, 고객 유형(신규·재렌탈·패키지 등), 의무사용기간, 관리 방식(방문·자가)에 따라 달라집니다. 견적 계산기에서 조건을 고르면 2026년 12월 요금표 기준 월 렌탈료와 의무기간 총액이 바로 계산됩니다. 표시 금액은 부가세 포함이며, 최종 금액은 계약 때 확정됩니다.",
"k": [
"렌탈료",
"가격",
"얼마",
"요금",
"비용",
"금액",
"견적",
"시세",
"렌탈비",
"월 얼마"
],
"t": "견적 계산기 열기",
"u": "https://www.niceeng-rental.co.kr/#quote"
},
{
"id": "regfee",
"q": "등록비나 설치비가 따로 있나요?",
"a": "2026년 12월 요금표 기준으로 등록비는 0원입니다. 설치 환경 때문에 따로 확인할 것이 있으면 설치 전에 먼저 안내해 드립니다.",
"k": [
"등록비",
"설치비",
"초기비용",
"초기 비용",
"가입비",
"선납"
]
},
{
"id": "vat",
"q": "표시된 금액에 부가세가 포함되어 있나요?",
"a": "네. 이 사이트에 표시되는 월 렌탈료는 부가세 포함 금액입니다.",
"k": [
"부가세",
"vat",
"부가가치세",
"세금 포함"
]
},
{
"id": "package",
"q": "2대 이상 함께 계약하면 더 저렴한가요?",
"a": "2대 이상을 동시에 계약하면 '패키지' 규정이 적용되는 제품이 있습니다. 견적 계산기에서 고객 상황을 '패키지 고객'으로 고르면 적용 금액을 바로 볼 수 있습니다.",
"k": [
"2대",
"두대",
"두 대",
"여러대",
"여러 대",
"패키지",
"같이",
"함께",
"묶음",
"세트",
"동시"
],
"t": "견적 계산기 열기",
"u": "https://www.niceeng-rental.co.kr/#quote"
},
{
"id": "rerental",
"q": "다른 회사 제품을 쓰고 있는데, 바꾸면 혜택이 있나요?",
"a": "기존 청호나이스 고객이나 다른 회사 제품에서 바꾸는 경우 '재렌탈' 규정이 적용되는 제품이 있습니다. 적용 여부와 확인할 사항은 상담 때 안내해 드립니다.",
"k": [
"재렌탈",
"타사",
"다른 회사",
"다른회사",
"코웨이",
"sk매직",
"쿠쿠",
"lg",
"갈아타",
"전환",
"바꾸",
"교체 할인"
]
},
{
"id": "promo",
"q": "이번 달 행사 제품이 있나요?",
"a": "매달 요금표에 행사(프로모션) 조건이 붙는 제품이 있습니다. 메인 화면 위쪽의 '이달의 행사'나 견적 계산기에서 '행사 고객'을 고르면 확인할 수 있습니다.",
"k": [
"행사",
"프로모션",
"이벤트",
"할인",
"특가",
"이번달",
"이번 달",
"이달"
],
"t": "이달의 행사 보기",
"u": "https://www.niceeng-rental.co.kr/#top"
},
{
"id": "lump",
"q": "렌탈 말고 일시불로 살 수도 있나요?",
"a": "일부 제품은 일시불 구매도 가능합니다. 가격과 조건이 제품마다 달라 상담으로 안내해 드립니다.",
"k": [
"일시불",
"구매",
"구입",
"현금",
"사는",
"살 수",
"완납"
]
},
{
"id": "quote",
"q": "견적서를 받아볼 수 있나요?",
"a": "네. 견적 계산기에서 제품을 담으면 PC 화면에서 견적서를 인쇄하거나 PDF로 저장할 수 있습니다. 상담 신청 때 이메일을 남기시면 견적 요약을 메일로도 보내 드립니다.",
"k": [
"견적서",
"pdf",
"출력",
"인쇄",
"메일로",
"이메일로"
]
},
{
"id": "obligation",
"q": "의무사용기간은 얼마나 되나요?",
"a": "제품과 조건에 따라 36·48·60·72·84개월 가운데에서 정해집니다(2026년 12월 요금표 기준). 기간이 길수록 월 렌탈료가 낮아지는 경우가 많으니, 견적 계산기에서 기간을 바꿔 가며 비교해 보세요.",
"k": [
"의무",
"의무사용",
"약정",
"계약기간",
"계약 기간",
"몇년",
"몇 년",
"개월"
],
"t": "의무기간·위약금 안내",
"u": "https://www.niceeng-rental.co.kr/guide-wiyakgeum/"
},
{
"id": "care",
"q": "방문관리와 자가관리는 무엇이 다른가요?",
"a": "방문관리는 관리 요원이 정해진 주기에 방문해 점검·관리하고, 자가관리는 필터를 택배로 받아 직접 교체하는 방식입니다. 자가관리가 월 렌탈료가 더 낮은 경우가 많습니다.",
"k": [
"방문관리",
"자가관리",
"셀프",
"직접 관리",
"관리 방식",
"코디",
"관리해"
],
"t": "필터·관리 방식 안내",
"u": "https://www.niceeng-rental.co.kr/guide-filter/"
},
{
"id": "inspection",
"q": "점검(방문) 주기는 어떻게 정해지나요?",
"a": "제품과 계약 조건에 따라 다릅니다. 같은 제품도 점검 주기를 길게 고르면 월 렌탈료가 낮아지는 경우가 있습니다. 견적 계산기와 견적서에 조건별 금액이 함께 표시됩니다.",
"k": [
"점검",
"주기",
"방문 주기",
"몇개월마다",
"몇 개월마다",
"개월마다"
]
},
{
"id": "process",
"q": "신청하면 어떤 순서로 진행되나요?",
"a": "① 상담 신청(또는 전화·카카오톡) → ② 담당자가 조건을 확인하고 견적 안내 → ③ 계약 → ④ 설치 일정을 잡고 방문 설치하는 순서입니다.",
"k": [
"절차",
"순서",
"진행",
"신청 방법",
"계약 방법",
"과정",
"어떻게 신청"
]
},
{
"id": "payment",
"q": "렌탈료는 어떻게 내나요?",
"a": "계약 때 정한 결제 수단으로 매달 납부합니다. 결제 수단과 제휴카드 할인 적용 여부는 계약 단계에서 안내해 드립니다.",
"k": [
"결제",
"납부",
"카드",
"자동이체",
"계좌",
"청구",
"제휴카드"
]
},
{
"id": "transfer",
"q": "명의변경이나 양도가 되나요?",
"a": "계약 조건에 따라 가능한 경우가 있습니다. 필요한 서류와 절차는 상담으로 확인해 주세요.",
"k": [
"명의변경",
"명의 변경",
"양도",
"승계",
"명의"
]
},
{
"id": "penalty",
"q": "중간에 해지하면 위약금이 있나요?",
"a": "의무사용기간 안에 해지하면 계약서에 정한 기준에 따라 위약금이 생길 수 있습니다. 금액은 제품과 사용한 기간에 따라 달라 계약서나 상담으로 확인하는 것이 정확합니다.",
"k": [
"위약금",
"해지",
"해약",
"중도",
"그만",
"끊고",
"해지하"
],
"t": "의무기간·위약금 안내",
"u": "https://www.niceeng-rental.co.kr/guide-wiyakgeum/"
},
{
"id": "withdraw",
"q": "설치 후 마음에 안 들면 반환할 수 있나요?",
"a": "관련 법령과 계약서에 따라 정해진 기간 안에는 청약철회(반환)가 가능한 경우가 있습니다. 기간과 비용(철거비 등)은 계약 조건마다 달라 계약 전에 함께 안내해 드립니다.",
"k": [
"청약철회",
"반환",
"반품",
"환불",
"철회",
"마음에 안",
"취소"
]
},
{
"id": "end",
"q": "의무사용기간이 끝나면 어떻게 되나요?",
"a": "계약 조건에 따라 계속 사용하거나 별도 절차를 밟게 됩니다. 만료 후 조건은 계약서에서 확인할 수 있고, 궁금하면 담당자에게 문의해 주세요.",
"k": [
"만료",
"끝나면",
"종료",
"소유권",
"계약 끝"
]
},
{
"id": "install",
"q": "설치는 언제 해 주나요?",
"a": "계약 후 재고와 지역 일정에 맞춰 설치 날짜를 잡아 드립니다. 일부 제품은 출고가 늦어질 수 있어 상담 때 예상 일정을 함께 알려 드립니다.",
"k": [
"설치일",
"언제 설치",
"며칠",
"배송",
"출고",
"설치 언제"
]
},
{
"id": "area",
"q": "우리 지역도 설치되나요?",
"a": "주소를 확인한 뒤 설치 가능 여부와 일정을 안내해 드립니다. 상담 신청 메모에 설치 지역(시·구)을 적어 주시면 더 빨리 확인할 수 있습니다.",
"k": [
"지역",
"지방",
"제주",
"설치 가능",
"어디까지",
"경기",
"부산",
"대구",
"광주",
"대전",
"인천",
"울산",
"세종",
"강원",
"충청",
"전라",
"경상"
]
},
{
"id": "move",
"q": "이사 가면 어떻게 하나요?",
"a": "해지하지 않고 이전설치로 계약을 이어 갈 수 있습니다. 비용과 일정은 계약 조건과 새 집 설치 환경에 따라 다르니, 이사 날짜가 정해지면 미리 연락 주세요.",
"k": [
"이사",
"이전",
"이전설치",
"옮기",
"새 집",
"새집"
],
"t": "이전설치 안내",
"u": "https://www.niceeng-rental.co.kr/guide-ijeon-seolchi/"
},
{
"id": "space",
"q": "설치 공간이 좁은데 가능할까요?",
"a": "제품마다 크기와 급수·배수·전원 조건이 다릅니다. 설치할 자리 사진과 폭·깊이를 카카오톡으로 보내 주시면 맞는 모델을 먼저 확인해 드립니다.",
"k": [
"좁",
"공간",
"자리",
"싱크대",
"원룸",
"폭",
"가로"
],
"t": "원룸·1인가구 안내",
"u": "https://www.niceeng-rental.co.kr/guide-onerum/"
},
{
"id": "filter",
"q": "필터는 언제 바꾸나요?",
"a": "필터 종류와 모델, 물 사용량에 따라 권장 주기가 다릅니다. 방문관리는 관리 요원이 주기에 맞춰 교체하고, 자가관리는 필터가 택배로 옵니다.",
"k": [
"필터",
"교체주기",
"필터 교체",
"카트리지"
],
"t": "필터 교체 주기 안내",
"u": "https://www.niceeng-rental.co.kr/guide-filter/"
},
{
"id": "warranty",
"q": "고장 나면 수리비를 내야 하나요?",
"a": "렌탈 계약기간에는 제품 무상 보증이 제공됩니다(고객 과실 등은 제외, 계약서 기준).",
"k": [
"고장",
"수리",
"as",
"에이에스",
"무상",
"보증",
"수리비",
"a/s"
]
},
{
"id": "existing",
"q": "지금 쓰는 제품의 고장·점검은 어디에 접수하나요?",
"a": "사용 중인 제품의 고장·점검 접수는 청호나이스 고객센터로 하시면 가장 빠릅니다. 저희를 통해 계약하신 고객은 담당자에게 연락 주셔도 접수를 도와 드립니다.",
"k": [
"접수",
"고객센터",
"기존 고객",
"쓰고 있는",
"사용 중",
"사용중"
],
"t": "청호나이스 고객센터 AS 접수(외부 사이트)",
"u": "https://help.chungho.com/service/as-register"
},
{
"id": "water-type",
"q": "직수형과 저수조형(역삼투압)은 무엇이 다른가요?",
"a": "직수형은 물을 받아 두지 않고 바로 거르고, 저수조형은 거른 물을 탱크에 담아 둡니다. 설치 자리, 배수 연결 가능 여부, 한 번에 쓰는 물의 양을 기준으로 고르는 것이 좋습니다.",
"k": [
"직수",
"저수조",
"역삼투압",
"ro",
"탱크"
],
"t": "직수형·저수조형 차이",
"u": "https://www.niceeng-rental.co.kr/blog/direct-vs-tank-water-purifier/"
},
{
"id": "ice",
"q": "얼음정수기는 어떤 모델이 있나요?",
"a": "아이스트리 플리, 뉴 아이스트리, 초소형 The M 등 여러 모델이 있습니다. 얼음 사용량과 설치 폭을 기준으로 고르시면 됩니다.",
"k": [
"얼음",
"아이스",
"제빙",
"아이스트리",
"더엠",
"the m"
],
"t": "얼음정수기 안내",
"u": "https://www.niceeng-rental.co.kr/eoreum-jeongsugi/"
},
{
"id": "water-pick",
"q": "정수기 모델은 어떻게 고르나요?",
"a": "냉수·온수·얼음이 필요한지, 설치 자리 폭, 가족 수를 먼저 정하면 후보가 좁혀집니다. 모델별 사양 비교 페이지와 견적 계산기에서 같은 조건으로 비교해 보세요.",
"k": [
"정수기",
"추천",
"어떤 정수기",
"냉온",
"냉수",
"온수"
],
"t": "정수기 모델 비교",
"u": "https://www.niceeng-rental.co.kr/models/"
},
{
"id": "bidet-models",
"q": "비데는 어떤 모델이 있나요?",
"a": "B350·B350 PLUS·B360·B370·B400(트윈노즐)·B600 PLUS·B700·에어버블 등이 2026년 12월 요금표에 있습니다. 노즐 구조, 살균·탈취 기능, 리모컨 여부로 고르시면 됩니다.",
"k": [
"비데",
"어떤 비데",
"비데 종류",
"비데 모델"
],
"t": "비데 렌탈 안내",
"u": "https://www.niceeng-rental.co.kr/bidet/"
},
{
"id": "bidet-fit",
"q": "우리 집 변기에 비데를 달 수 있나요?",
"a": "좌변기 크기·형태와 변기 근처 콘센트 위치를 확인해야 합니다. 변기를 위·옆에서 찍은 사진과 콘센트 위치 사진을 보내 주시면 맞는 모델을 확인해 드립니다.",
"k": [
"변기",
"콘센트",
"호환",
"소형변좌",
"변좌",
"도기",
"달 수"
]
},
{
"id": "bidet-b400",
"q": "B400 트윈노즐 비데는 어떤 제품인가요?",
"a": "모델명 BD-40D60으로, 노즐이 두 개인 트윈노즐 구조의 비데입니다. 청호나이스몰 표기 기준 방수등급 IPX5, 대기전력저감우수제품입니다. 자세한 사양은 모델 페이지에서 확인하세요.",
"k": [
"b400",
"트윈",
"트윈노즐",
"bd-40d60"
],
"t": "B400 사양 보기",
"u": "https://www.niceeng-rental.co.kr/models/bidet-b400/"
},
{
"id": "bidet-power",
"q": "비데 전기요금이 많이 나오나요?",
"a": "모델마다 소비전력과 에너지 표시가 다릅니다. 에너지소비효율 등급이 표기된 모델도 있고, 대기전력저감우수제품으로 표기된 모델도 있습니다. 모델 페이지의 사양표에서 확인하실 수 있습니다.",
"k": [
"전기",
"전기세",
"전기요금",
"소비전력",
"등급",
"에너지"
]
},
{
"id": "air-pick",
"q": "공기청정기는 어떻게 고르나요?",
"a": "쓰는 공간의 평형을 먼저 확인하고, 그보다 적용 면적이 넉넉한 모델을 고르는 것이 일반적입니다. 가습·환기 같은 기능이 필요한지도 함께 정하면 후보가 좁혀집니다.",
"k": [
"공기청정기",
"평수",
"평형",
"거실",
"적용면적",
"적용 면적"
],
"t": "공기청정기 렌탈 안내",
"u": "https://www.niceeng-rental.co.kr/gonggi-cheongjeonggi/"
},
{
"id": "air-models",
"q": "공기청정기는 어떤 모델이 있나요?",
"a": "A400·AH1200 가습·환기 OA·A600S·휘바람 숨소리3·NEW HERO 2·A880·디오·하이마운틴·클린업·서밋 타워 등이 2026년 12월 요금표에 있습니다. 모델별 적용 평형과 필터 구성은 모델 페이지에서 확인하세요.",
"k": [
"청정기 모델",
"청정기 종류",
"하이마운틴",
"서밋",
"디오",
"a600s",
"new hero",
"뉴히어로",
"클린업",
"ah1200",
"가습",
"환기"
],
"t": "공기청정기 렌탈 안내",
"u": "https://www.niceeng-rental.co.kr/gonggi-cheongjeonggi/"
},
{
"id": "mat-size",
"q": "매트리스는 어떤 사이즈가 있나요?",
"a": "S·SS·Q·K·LK 사이즈로 구성되며, 모델마다 제공 사이즈가 다릅니다. 침대 프레임 크기와 방 크기를 함께 재고 고르세요.",
"k": [
"매트리스",
"사이즈",
"싱글",
"슈퍼싱글",
"퀸",
"킹",
"라지킹",
"ss",
"lk"
],
"t": "매트리스 렌탈 안내",
"u": "https://www.niceeng-rental.co.kr/mattress/"
},
{
"id": "frame",
"q": "침대 프레임도 렌탈할 수 있나요?",
"a": "네. 스프링에어 프레임(FB·FU·FT·FG), 청호 프레임(FS·FC·FH·FBT·WB), 파운데이션이 요금표에 있어 매트리스와 함께 구성할 수 있습니다. 사이즈는 매트리스와 맞춰 고르세요.",
"k": [
"프레임",
"침대",
"침대틀",
"파운데이션",
"헤드보드",
"수납",
"스프링에어",
"판넬"
],
"t": "침대 프레임 렌탈 안내",
"u": "https://www.niceeng-rental.co.kr/frame/"
},
{
"id": "mat-care",
"q": "매트리스 렌탈은 관리도 해 주나요?",
"a": "관리 서비스가 포함된 구성이 있습니다. 관리 내용과 주기는 모델과 계약 조건에 따라 달라 상담 때 함께 안내해 드립니다.",
"k": [
"매트리스 관리",
"케어",
"홈케어",
"청소",
"세탁",
"커버"
]
},
{
"id": "mat-heat",
"q": "온열·쿨링 매트리스도 있나요?",
"a": "듀얼 드림 온열·듀얼 코지 온열 같은 온열 모델과 쿨에어 매트리스가 있습니다. 전기 사용과 관리 방법은 모델마다 달라 상담에서 함께 안내해 드립니다.",
"k": [
"온열",
"따뜻",
"쿨링",
"시원",
"쿨에어",
"전기매트"
]
},
{
"id": "business",
"q": "사업자(법인)로 계약할 수 있나요?",
"a": "네. 견적 계산기에서 고객 유형을 '기업'으로 고르면 사업자 기준 금액을 볼 수 있습니다. 세금계산서 등 증빙 처리는 계약 때 함께 확인해 드립니다.",
"k": [
"사업자",
"법인",
"회사",
"기업",
"세금계산서",
"계산서",
"비용처리",
"사무실",
"매장"
],
"t": "사무실·매장 렌탈 안내",
"u": "https://www.niceeng-rental.co.kr/office/"
},
{
"id": "edu",
"q": "학교나 교육기관도 렌탈할 수 있나요?",
"a": "학교 등 교육기관에는 '교육기관' 규정이 따로 있습니다(학원 제외). 해당 여부는 사업자등록증 기준으로 확인합니다. 아이들이 쓰는 공간이라면 온수 안전 기능도 함께 확인하세요.",
"k": [
"학교",
"어린이집",
"유치원",
"교육기관",
"학원",
"단체",
"기관"
]
},
{
"id": "dealer",
"q": "공식몰이 아닌데 정품인가요?",
"a": "저희는 청호나이스 제품을 취급하는 판매점(대리점)입니다. 취급하는 제품은 동일한 정품이며, 본사 직영몰과는 별개의 판매 채널입니다.",
"k": [
"정품",
"공식",
"본사",
"대리점",
"판매점",
"믿을",
"직영"
]
},
{
"id": "contact",
"q": "상담은 어떻게 받나요?",
"a": "상담 신청 양식, 전화(010-8717-5749), 카카오톡 가운데 편한 방법으로 연락 주세요. 담당자가 확인한 뒤 연락드립니다.",
"k": [
"상담",
"연락",
"전화",
"문의",
"카톡",
"카카오",
"통화",
"상담원",
"사람",
"직원"
],
"t": "상담 신청하기",
"u": "https://www.niceeng-rental.co.kr/#contact"
},
{
"id": "when",
"q": "신청하면 언제 연락이 오나요?",
"a": "접수 순서대로 담당자가 확인한 뒤 연락드립니다. 급하시면 전화(010-8717-5749)나 카카오톡으로 바로 문의해 주세요.",
"k": [
"언제 연락",
"연락 언제",
"기다",
"회신",
"연락이 안",
"답이 없"
]
},
{
"id": "privacy",
"q": "남긴 개인정보는 어떻게 관리되나요?",
"a": "상담 목적으로만 쓰고, 상담이 끝나면 6개월 안에 파기합니다(계약을 맺으면 관계 법령이 정한 기간 동안 보관). 자세한 내용은 개인정보처리방침에서 확인하세요.",
"k": [
"개인정보",
"정보 보호",
"파기",
"번호 삭제",
"삭제"
],
"t": "개인정보처리방침",
"u": "https://www.niceeng-rental.co.kr/privacy/"
}
];
/* faq:end */

/* ── 웹앱 진입점 ─────────────────────────────── */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    if (!e || !e.postData || !e.postData.contents || e.postData.contents.length > LIMIT.BODY_MAX) return out_('bad');
    var d = clean_(JSON.parse(e.postData.contents));
    if (d.hp) return out_('ok');                                   // 숨은 칸이 채워짐 → 봇
    if (!d.name || d.phoneDigits.length < 9) return out_('bad');
    lock.waitLock(15000);
    if (!rate_('p:' + d.phoneDigits, LIMIT.PER_PHONE_10MIN, 600)) return out_('ok');
    var flags = [];
    if (d.elapsed && d.elapsed < LIMIT.MIN_FILL_MS) flags.push('빠른입력');
    if (!rate_('all', LIMIT.ALL_10MIN, 600)) flags.push('과다접수');
    if (d.agree !== '동의') flags.push('동의값없음');
    var reply = '해당없음(이메일 없음)';
    if (d.email) reply = flags.length ? '보류(확인필요)' : sendReply_(d);
    var rec = record_(d, flags, reply);
    notifyAdmin_(d, flags, reply, rec);
    return out_('ok');
  } catch (err) {
    console.error(err);
    try {
      MailApp.sendEmail(CONFIG.ADMIN_TO, '[청호나이스 렌탈 상담신청] 처리 오류 — 내용 확인 필요',
        String((err && err.stack) || err) + '\n\n' + (e && e.postData ? String(e.postData.contents).slice(0, 4000) : ''));
    } catch (x) {}
    return out_('error');
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

function doGet() {
  return ContentService.createTextOutput('ok').setMimeType(ContentService.MimeType.TEXT);
}

/* 처음 한 번 실행: 권한 승인, 접수 시트 만들기, 월 1회 오래된 접수 정리 예약, 담당자에게 시험 메일 */
function setup() {
  var sh = sheet_();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'cleanup') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('cleanup').timeBased().onMonthDay(1).atHour(6).create();
  MailApp.sendEmail(CONFIG.ADMIN_TO, '[청호나이스 렌탈 상담신청] 자동 응답 v2 설정 완료',
    '접수 시트: ' + sh.getParent().getUrl() + '\n오늘 남은 메일 발송 한도: ' + MailApp.getRemainingDailyQuota());
}

/* 개인정보 보유기간(상담 종료 후 6개월) 정리: 190일 지난 행 중 처리상태에 '계약'이 없는 행을 지운다 */
function cleanup() {
  var sh = sheet_(), last = sh.getLastRow();
  if (last < 2) return;
  var rows = sh.getRange(2, 1, last - 1, HEAD.length).getValues();
  var cut = new Date(Date.now() - 190 * 864e5), stIdx = HEAD.indexOf('처리상태');
  for (var i = rows.length - 1; i >= 0; i--) {
    var v = rows[i][0];
    var t = v instanceof Date ? v : new Date(String(v).replace(' ', 'T') + '+09:00');
    if (!isNaN(t) && t < cut && String(rows[i][stIdx]).indexOf('계약') < 0) sh.deleteRow(i + 2);
  }
}

/* ── 입력 정리 ───────────────────────────────── */
function str_(v, max) {
  v = (v == null ? '' : String(v)).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  return v.length > max ? v.slice(0, max) : v;
}

function clean_(r) {
  var d = {};
  d.name = str_(r['이름'], 40);
  d.phone = str_(r['연락처'], 20);
  d.phoneDigits = d.phone.replace(/\D/g, '');
  d.email = str_(r['이메일'], 100).toLowerCase();
  if (d.email && !/^[^\s@<>()",;:]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(d.email)) d.email = '';
  d.cust = str_(r['고객유형'], 20);
  d.sit = str_(r['상황'], 30);
  d.time = str_(r['연락희망'], 30);
  d.memo = str_(r['메모'], 1200).replace(/\n?\[(회신 이메일|연락 희망)\][^\n]*/g, '').trim();
  d.quote = str_(r['견적'], 5000);
  d.month = /^\d{4}년 \d{1,2}월$/.test(str_(r['요금표'], 20)) ? str_(r['요금표'], 20) : '';
  d.ad = str_(r['광고수신동의'], 10) === '동의' ? '동의' : '미동의';
  d.agree = str_(r['개인정보동의'], 10);
  d.ver = str_(r['동의버전'], 20);
  d.page = str_(r['페이지'], 200);
  d.hp = str_(r['website'], 200);
  d.elapsed = parseInt(r['경과ms'], 10) || 0;
  return d;
}

function rate_(key, max, sec) {
  var c = CacheService.getScriptCache(), k = 'rl:' + key, n = parseInt(c.get(k) || '0', 10);
  if (n >= max) return false;
  c.put(k, String(n + 1), sec);
  return true;
}

/* 홈페이지 견적 형식에 맞는 줄만 남긴다 (링크·임의 문구 차단) */
function quoteLines_(q) {
  var out = [];
  String(q || '').split(/\r?\n/).forEach(function (l) {
    l = l.trim();
    if (!l || l.length > 170 || /https?:|www\.|\.(com|net|kr|org|io|me|ly|co)\b|[<>]/i.test(l)) return;
    var item = /^· /.test(l) && /\[[A-Z]\d{5}\]/.test(l) && /의무 \d{1,3}개월/.test(l) && /월 [\d,]{1,9}원/.test(l);
    var total = /^합계 \d{1,3}대 · 월 [\d,]{1,10}원 · 의무기간 총액 [\d,]{1,12}원 · 등록비 0원$/.test(l);
    if (item || total) out.push(l);
  });
  return out.slice(0, 25);
}

/* ── 질문 키워드로 안내 고르기 (홈페이지 상담 도우미와 같은 규칙) ── */
function matchFaq_(text, n) {
  var t = String(text || '').toLowerCase(), flat = t.replace(/\s+/g, ''), scored = [];
  FAQ.forEach(function (f) {
    var s = 0;
    f.k.forEach(function (kw) {
      if (!kw) return;
      var hit = /^[a-z0-9\/]{1,3}$/.test(kw)   // as·ro·lg 같은 짧은 영문은 단어로만
        ? new RegExp('(^|[^a-z0-9])' + kw.replace('/', '\\/') + '([^a-z0-9]|$)').test(t)
        : (t.indexOf(kw) >= 0 || flat.indexOf(kw.replace(/\s+/g, '')) >= 0);
      if (hit) s += kw.length >= 3 ? 2 : 1;
    });
    if (s > 0) scored.push({ f: f, s: s });
  });
  scored.sort(function (a, b) { return b.s - a.s; });
  return scored.slice(0, n).map(function (x) { return x.f; });
}

function byId_(id) {
  for (var i = 0; i < FAQ.length; i++) if (FAQ[i].id === id) return FAQ[i];
  return null;
}

/* 메모로 고른 안내가 3개 미만이면 담은 제품군에 맞는 안내를 채운다 */
function answersFor_(d, lines) {
  var picked = d.memo ? matchFaq_(d.memo, 3) : [];
  var joined = lines.join(' ');
  var extra = [];
  if (/비데/.test(joined)) extra.push('bidet-fit');
  if (/매트리스|프레임|파운데이션/.test(joined)) extra.push('mat-size', 'frame');
  if (/정수기/.test(joined)) extra.push('space');
  if (/청정기/.test(joined)) extra.push('air-pick');
  extra.push('penalty', 'move');
  for (var i = 0; i < extra.length && picked.length < 3; i++) {
    var f = byId_(extra[i]);
    if (f && picked.indexOf(f) < 0) picked.push(f);
  }
  return picked;
}

/* ── 고객 자동 회신 ───────────────────────────── */
function sendReply_(d) {
  var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  var props = PropertiesService.getScriptProperties();
  var n = parseInt(props.getProperty('ar:' + today) || '0', 10);
  if (n >= LIMIT.AUTO_REPLY_PER_DAY) return '보류(하루 한도)';
  var cache = CacheService.getScriptCache();
  if (cache.get('em:' + d.email)) return '보류(6시간 내 같은 주소)';
  if (MailApp.getRemainingDailyQuota() < 10) return '보류(메일 한도)';
  var lines = quoteLines_(d.quote);
  var html = replyHtml_(d, lines, answersFor_(d, lines));
  MailApp.sendEmail({
    to: d.email,
    subject: '[청호나이스 렌탈] 상담 신청이 접수되었습니다',
    htmlBody: html,
    body: html.replace(/<br\s*\/?>/g, '\n').replace(/<\/(p|h2|h3|li|div)>/g, '\n').replace(/<[^>]+>/g, '')
              .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\n{3,}/g, '\n\n'),
    name: CONFIG.SENDER_NAME,
    replyTo: CONFIG.REPLY_TO
  });
  props.setProperty('ar:' + today, String(n + 1));
  cache.put('em:' + d.email, '1', 21600);
  return '발송';
}

function esc_(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function replyHtml_(d, lines, answers) {
  var name = /^[가-힣A-Za-z][가-힣A-Za-z .·]{0,19}$/.test(d.name) ? d.name : '고객';
  var P = 'margin:0 0 12px;font-size:15px;line-height:1.75;color:#1d1d1f';
  var H = 'margin:26px 0 10px;font-size:16px;color:#1d1d1f';
  var A = 'color:#0a63e8;text-decoration:underline';
  var h = '<div style="max-width:560px;margin:0 auto;padding:8px 4px;font-family:\'Apple SD Gothic Neo\',\'Malgun Gothic\',sans-serif">';
  h += '<h2 style="margin:0 0 14px;font-size:20px;color:#1d1d1f">' + esc_(name) + '님, 상담 신청이 접수되었습니다</h2>';
  h += '<p style="' + P + '">담당자가 확인한 뒤 남겨 주신 연락처로 연락드립니다' + (d.time ? ' (연락 희망: ' + esc_(d.time) + ')' : '') + '. '
     + '급하시면 전화 <a style="' + A + '" href="tel:' + esc_(CONFIG.PHONE) + '">' + esc_(CONFIG.PHONE) + '</a> 또는 '
     + '<a style="' + A + '" href="' + esc_(CONFIG.KAKAO) + '">카카오톡</a>으로 바로 문의해 주세요.</p>';
  if (lines.length) {
    h += '<h3 style="' + H + '">신청하신 견적 요약</h3>';
    h += '<div style="background:#f5f5f7;border-radius:12px;padding:14px 16px;font-size:14px;line-height:1.8;color:#1d1d1f">'
       + lines.map(esc_).join('<br>') + '</div>';
    h += '<p style="margin:8px 0 0;font-size:12.5px;color:#6e6e73">' + esc_(d.month ? d.month + ' 요금표 기준' : '홈페이지 요금표 기준')
       + ' · 부가세 포함 · 최종 금액과 조건은 계약 때 확정됩니다.</p>';
  }
  h += '<h3 style="' + H + '">진행 순서</h3><ol style="margin:0;padding-left:20px;font-size:15px;line-height:1.9;color:#1d1d1f">'
     + '<li>담당자 연락 · 조건 확인</li><li>견적 확정 안내</li><li>계약</li><li>설치 일정 확정 후 방문 설치</li></ol>';
  if (answers.length) {
    h += '<h3 style="' + H + '">' + (d.memo ? '문의하신 내용과 관련된 안내' : '많이 묻는 질문') + '</h3>';
    answers.forEach(function (f) {
      h += '<p style="' + P + '"><b>Q. ' + esc_(f.q) + '</b><br>' + esc_(f.a)
         + (f.u ? '<br><a style="' + A + '" href="' + esc_(f.u) + '">' + esc_(f.t || '자세히 보기') + '</a>' : '') + '</p>';
    });
  }
  if (d.memo) h += '<p style="' + P + '">남겨 주신 질문은 담당자가 연락드릴 때 함께 답변드리겠습니다.</p>';
  h += '<p style="' + P + '"><a style="' + A + '" href="' + esc_(CONFIG.SITE) + '/#quote">견적 계산기 다시 보기</a> · '
     + '<a style="' + A + '" href="' + esc_(CONFIG.SITE) + '/faq/">자주 묻는 질문</a></p>';
  h += '<hr style="border:0;border-top:1px solid #e3e3e8;margin:24px 0 12px">';
  h += '<p style="margin:0;font-size:12px;line-height:1.7;color:#86868b">이 메일은 ' + esc_(CONFIG.SITE.replace(/^https?:\/\//, ''))
     + ' 상담 신청 때 입력하신 주소로 자동 발송되었습니다. 직접 신청하지 않으셨다면 이 메일은 무시해 주세요. '
     + '회신하시면 담당자에게 전달됩니다.<br>' + esc_(CONFIG.BIZ_LINE) + '</p></div>';
  return h;
}

/* ── 기록·알림 ─────────────────────────────── */
function sheet_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('SHEET_ID'), ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (x) { ss = null; } }
  if (!ss) { ss = SpreadsheetApp.create(SHEET_TITLE); props.setProperty('SHEET_ID', ss.getId()); }
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) { sh = ss.getSheets()[0]; sh.setName(SHEET_NAME); }
  if (sh.getLastRow() === 0) { sh.appendRow(HEAD); sh.setFrozenRows(1); }
  return sh;
}

function safe_(v) {   // 시트 수식 주입 방지
  v = String(v == null ? '' : v);
  return /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
}

function record_(d, flags, reply) {
  var at = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  try {
    var sh = sheet_();
    sh.appendRow([at, d.name, d.phone, d.email, d.cust, d.sit, d.time, d.memo, d.quote, d.month,
                  d.ad, d.agree || '(값 없음)', d.ver, d.page, reply, flags.join(','), '신규', ''].map(safe_));
    return { url: sh.getParent().getUrl(), at: at };
  } catch (err) {
    console.error(err);
    return { url: '', at: at, error: String(err) };
  }
}

function notifyAdmin_(d, flags, reply, rec) {
  var first = (quoteLines_(d.quote)[0] || '').replace(/^· /, '').replace(/ \[.*$/, '');
  var subject = '[청호나이스 렌탈 상담신청] ' + d.name + (first ? ' · ' + first : '') + (flags.length ? ' [확인필요]' : '');
  var lines = [
    '이름: ' + d.name,
    '연락처: ' + d.phone,
    '이메일: ' + (d.email || '-'),
    '고객유형: ' + d.cust,
    '상황: ' + d.sit,
    '연락 희망: ' + (d.time || '-'),
    '남긴 말: ' + (d.memo || '-'),
    '접수시각: ' + rec.at,
    '광고수신동의: ' + d.ad,
    '유입 페이지: ' + (d.page || '-'),
    '고객 자동 회신: ' + reply,
    flags.length ? '확인 필요: ' + flags.join(', ') + ' (봇일 수 있음 — 통화 전에 내용 확인)' : '',
    rec.url ? '접수 시트: ' + rec.url : (rec.error ? '시트 기록 실패: ' + rec.error : ''),
    '',
    '[견적 내용]',
    d.quote
  ].filter(function (x, i) { return x !== '' || i === 13; });
  MailApp.sendEmail({ to: CONFIG.ADMIN_TO, subject: subject, body: lines.join('\n'), name: '청호렌탈 홈페이지' });
}

function out_(r) {
  return ContentService.createTextOutput(JSON.stringify({ result: r })).setMimeType(ContentService.MimeType.JSON);
}
