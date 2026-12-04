export function MinorConsent({ checked, onChange, light = false }: { checked: boolean; onChange: (next: boolean) => void; light?: boolean }) {
  return (
    <label className={`mt-3 flex items-start gap-2 text-left text-[12px] leading-snug ${light ? "text-[#D1D5DB]" : "text-[#4B5563]"}`}>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-0.5" />
      <span>만 19세 미만 미성년자는 법정대리인(부모님) 동의 후 결제해야 합니다</span>
    </label>
  );
}
