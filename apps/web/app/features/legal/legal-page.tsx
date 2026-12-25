import { Card, Muted, PAGE_H1, Section } from "../marketing/primitives";
import type { LegalDocument } from "./legal-text";

export function LegalPage({ document }: { document: LegalDocument }) {
  return (
    <Section narrow>
      <h1 className={PAGE_H1}>{document.title}</h1>
      <p role="note" className="mb-6 text-orange">
        Draft: not yet published as final. LOOP Ltd is being incorporated.
      </p>
      <Card>
        <dl className="mb-6 grid gap-2 text-sm">
          {document.details.map(([label, value]) => (
            <div key={label}>
              <dt className="inline font-bold text-fg">{label}: </dt>
              <dd className="inline text-muted">{value}</dd>
            </div>
          ))}
        </dl>
        <ol className="grid list-decimal gap-4 pl-5">
          {document.sections.map(([heading, body]) => (
            <li key={heading}>
              <h2 className="font-bold text-fg">{heading}</h2>
              <Muted className="break-words">{body}</Muted>
            </li>
          ))}
        </ol>
      </Card>
    </Section>
  );
}
