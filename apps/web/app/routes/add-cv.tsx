import { AddCvPage } from "../features/join/add-cv-page";

export function meta() {
  return [{ title: "Add your CV — LOOP" }, { name: "robots", content: "noindex" }];
}

export default function AddCv() {
  return <AddCvPage />;
}
