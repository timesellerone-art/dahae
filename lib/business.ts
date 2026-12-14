export const BUSINESS = {
  owner: "대표자명을 입력하세요",
  registrationNumber: "사업자등록번호",
  mailOrderNumber: "통신판매업신고번호",
  address: "사업장 주소",
  support: "고객센터 연락처",
};

export const LEGAL_DOCS = {
  terms: {
    title: "이용약관",
    body: `OBRA는 말과 사진으로 생활과 비즈니스 도움을 제공하는 무료 디지털 서비스입니다.
질문과 서류 분석은 로그인이나 결제 없이 이용할 수 있습니다.
서비스 이용 중 표시되는 제휴 안내는 정보 제공이며, 제휴사를 통해 수수료를 받을 수 있습니다.`,
  },
  privacy: {
    title: "개인정보처리방침",
    body: `OBRA는 기기 식별값, 연령대, 성별, 질문 내용을 서비스 제공을 위해 처리합니다.
로그인 시 카카오·네이버·구글·전화번호 인증으로 받은 식별자는 계정 연동에만 씁니다.
업로드한 서류와 사진은 분석 후 서버에 저장하지 않습니다.
이용자는 고객센터로 열람·삭제를 요청할 수 있습니다.
공공데이터 조회에 필요한 위치는 해당 질문을 처리할 때만 사용합니다.`,
  },
  refund: {
    title: "환불·청약철회 정책",
    body: `OBRA는 이용료를 받지 않는 무료 서비스입니다.
별도의 구독 결제와 환불 절차는 없습니다.
제휴 링크를 통한 외부 상품 계약은 해당 제휴사의 정책을 따릅니다.`,
  },
} as const;

export type LegalDocId = keyof typeof LEGAL_DOCS;
