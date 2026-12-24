import { LegalPage } from "../features/legal/legal-page";
import { PRIVACY } from "../features/legal/legal-text";

export function meta() {
  return [{ title: "Contractor Privacy Notice — LOOP" }];
}

export default function Privacy() {
  return <LegalPage document={PRIVACY} />;
}
