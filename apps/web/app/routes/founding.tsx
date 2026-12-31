import { Section } from "../features/marketing/primitives";
import { Programmes } from "../features/marketing/programmes";

export function meta() {
  return [{ title: "Founding Membership — LOOP" }];
}

export default function Founding() {
  return (
    <Section narrow>
      <Programmes as="h1" />
    </Section>
  );
}
