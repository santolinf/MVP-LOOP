import { LegalPage } from "../features/legal/legal-page";
import { TERMS } from "../features/legal/legal-text";

export function meta() {
  return [{ title: "Contractor Terms — LOOP" }];
}

export default function Terms() {
  return <LegalPage document={TERMS} />;
}
