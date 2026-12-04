import { Link } from "react-router-dom";
import { guides, type Question } from "../guideContent";
import { T } from "./ui";

export function GuideLinks() {
  return (
    <nav aria-label="GitHub guides" className="flex flex-wrap gap-x-5 text-sm">
      {Object.values(guides).map((guide) => (
        <Link key={guide.path} to={guide.path} className="inline-flex min-h-11 items-center underline">{guide.linkLabel}</Link>
      ))}
    </nav>
  );
}

export function Steps({ steps }: { steps: string[] }) {
  return <ol className="my-4 list-decimal space-y-2 pl-6">{steps.map((step) => <li key={step}>{step}</li>)}</ol>;
}

export function GuideQuestions({ questions }: { questions: Question[] }) {
  return (
    <section className="mt-6">
      <h2 className={T.h2}>Common questions</h2>
      {questions.map(({ q, a }) => (
        <details key={q} className="border-b border-edge">
          <summary className="cursor-pointer py-3 font-medium">{q}</summary>
          <p className="pb-3">{a}</p>
        </details>
      ))}
    </section>
  );
}
