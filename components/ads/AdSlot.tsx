export function AdSlot() {
  return (
    <div
      id="orba-ad-slot"
      className="flex h-full max-h-[28rem] w-full max-w-lg flex-col items-center justify-center gap-3 rounded-[28px] bg-white px-6 text-center"
      style={{ boxShadow: "0 18px 40px -22px rgba(31,41,55,0.45)" }}
    >
      <p className="text-[0.8rem] font-bold tracking-[0.14em] text-[#9CA3AF]">AD</p>
      <p className="text-[1.2rem] leading-snug font-black tracking-[-0.03em] text-[#1F2937]">광고</p>
      <p className="font-medium text-[#6B7280]">이 자리에 전면 광고가 들어갑니다.</p>
    </div>
  );
}
