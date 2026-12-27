import { LegalPage } from "../features/legal/legal-page";
import { PRIVACY } from "../features/legal/legal-text";
import { VisitCounting } from "../features/legal/visit-counting";

export function meta() {
  return [{ title: "Contractor Privacy Notice — LOOP" }];
}

export default function Privacy() {
  return <LegalPage document={PRIVACY} extras={{ Cookies: <VisitCounting /> }} />;
}
