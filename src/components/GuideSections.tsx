import { ArrowUpRight, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { guides, type Question } from "../guideContent";

export function GuideLinks() {
  return (
    <nav aria-label="GitHub guides" className="guide-links">
      {Object.values(guides).map((guide) => (
        <Link key={guide.path} to={guide.path}>{guide.linkLabel}<ArrowUpRight size={16} aria-hidden="true" /></Link>
      ))}
    </nav>
  );
}

export function Steps({ steps }: { steps: string[] }) {
  return (
    <ol className="guide-steps">
      {steps.map((step, index) => (
        <li key={step}><span className="step-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><span>{step}</span></li>
      ))}
    </ol>
  );
}

export function GuideQuestions({ questions }: { questions: Question[] }) {
  return (
    <section className="guide-questions" id="common-questions">
      <h2>Common questions</h2>
      {questions.map(({ q, a }) => (
        <details key={q}>
          <summary>{q}<Plus size={18} aria-hidden="true" /></summary>
          <p>{a}</p>
        </details>
      ))}
    </section>
  );
}
