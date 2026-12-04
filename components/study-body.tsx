import { presentStudy } from "@/lib/math-text";
import { splitStudySections } from "@/lib/study-answer";

export function StudyBody({ text }: { text: string }) {
  const clean = presentStudy(text);
  const sections = splitStudySections(clean);
  if (sections.length < 2) {
    return <p className="min-w-0 flex-1 whitespace-pre-wrap text-[16px] leading-[1.75] font-medium text-[#F3F4F6]">{clean}</p>;
  }
  return (
    <div className="min-w-0 flex-1">
      {sections.map((section) => (
        <section key={section.title} className="border-t border-white/15 pt-4 pb-1 first:border-t-0 first:pt-0">
          <h3 className="text-[15px] font-bold tracking-tight text-[#7CE0C3]">{section.title}</h3>
          <p className="mt-2 whitespace-pre-wrap text-[16px] leading-[1.75] font-medium text-[#F3F4F6]">{section.body}</p>
        </section>
      ))}
    </div>
  );
}
