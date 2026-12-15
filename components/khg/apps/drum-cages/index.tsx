import { Manrope } from "next/font/google";
import { NEXT_REVIEW, QUESTIONS, QUESTIONS_NOTE, SHEET_URL, loadCages } from "@/lib/khg/apps/drum-cages";
import { CagesApp } from "./cages-app";
import "./style.css";

// The app's own font and weights (docs/khg-apps-rules.md section 7), on the wrapper only.
const manrope = Manrope({ variable: "--khg-cages-font", weight: ["400", "600", "700", "800"], subsets: ["latin"] });

/** Drum storage cages (reference/khg-apps/drum-cages.html), read only, live from the CAGES sheet. */
export default async function App() {
  const data = await loadCages();
  return (
    <div className={`khg-cages ${manrope.variable}`}>
      <CagesApp data={data} texts={{ nextReview: NEXT_REVIEW, questions: QUESTIONS, questionsNote: QUESTIONS_NOTE, sheetUrl: SHEET_URL }} />
    </div>
  );
}
