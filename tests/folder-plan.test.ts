import { describe, expect, it } from "vitest";
import { paperInfo } from "@/lib/bank/names";
import { planFile } from "@/lib/resources/folder-plan";

const ok = (rel: string) => {
  const r = planFile(rel);
  if (r.skip !== undefined) throw new Error(`skipped: ${r.skip}`);
  return r;
};

describe("sorting a resources folder into courses", () => {
  it("files school-named IB papers with clear titles that pair question papers and mark schemes", () => {
    const qp = ok("Economics\\HL\\Paper 2\\2024 May TZ1 - Economics HL and SL Paper 2 - Question paper.pdf");
    expect(qp).toMatchObject({ course: "ib-economics", category: "exam_practice", level: null, title: "IB Economics · May 2024 · TZ1 · Paper 2 (HL and SL) · Question paper" });
    const ms = ok("Business Management\\SL\\Paper 2\\2024 Nov TZ2 - BM SL Paper 2 - Markscheme.pdf");
    expect(ms).toMatchObject({ course: "ib-business-management", category: "answers", level: "sl", title: "IB Business Management · November 2024 · TZ2 · Paper 2 (SL) · Mark scheme" });
    expect(paperInfo(ms.fileName).paperKey).toBe(paperInfo(ok("Business Management\\SL\\Paper 2\\2024 Nov TZ2 - BM SL Paper 2 - Question paper.pdf").fileName).paperKey);
  });

  it("dates IB's own file names from their folders, and sends Business Management papers to that course from any folder", () => {
    const r = ok("Economics\\Eco Practice Qns\\paper 3 Economics\\3. Past Papers BM\\2018\\May\\Business_management_paper_1__HL_markscheme.pdf");
    expect(r).toMatchObject({ course: "ib-business-management", category: "answers", level: "hl", title: "IB Business Management · May 2018 · Paper 1 (HL) · Mark scheme" });
    expect(ok("Economics\\Eco Practice Qns\\past papers\\Nov 2024 IB papers\\Economics_paper_1__TZ2_SL.pdf").title).toBe("IB Economics · November 2024 · TZ2 · Paper 1 (SL) · Question paper");
  });

  it("files Cambridge papers under their new courses, with the code beside the name", () => {
    expect(ok("IGCSE\\Economics\\Paper 1 - Multiple choice\\2023 May-June 0455-11 - IGCSE Economics Paper 1 - Question paper.pdf")).toMatchObject({
      course: "igcse-economics",
      title: "IGCSE Economics (0455) · June 2023 · Paper 1 (variant 1) · Question paper",
    });
    expect(ok("AS and A Level\\Business\\AS Level\\Paper 2 - Business Concepts 2\\2024 Oct-Nov 9609-23 - A Level Business Paper 2 - Question paper.pdf")).toMatchObject({ course: "a-level-business", level: "as" });
    expect(ok("IGCSE\\Business Studies\\Paper 2 - Case study\\2020 Feb-Mar 0450-22 - IGCSE Business Studies Paper 2 - Case study.pdf")).toMatchObject({ course: "igcse-business-studies", category: "exam_practice" });
  });

  it("routes by what a book is about, not only where it sits", () => {
    expect(ok("Business Management\\Business management Text books\\ib-academy.nl+Economics+HL.pdf").course).toBe("ib-economics");
    expect(ok("Business Management\\Business management Text books\\Cambridge International AS  A Level Business Coursebook  4th edition.pdf").course).toBe("a-level-business");
  });

  it("gives notes, worksheets and answers a type, and Business Management material its unit", () => {
    expect(ok("Business Management\\Business management Text books\\BM material\\Finance\\Class resources\\PPT\\PPT\\3.7 Cash Flow PPT.pptx")).toMatchObject({ category: "revision", unit: 3 });
    expect(ok("Business Management\\Business management Text books\\BM material\\HRM\\Motivation\\Motivation_2.4_Answer_Key.pdf")).toMatchObject({ category: "answers", unit: 2 });
    expect(ok("Economics\\General\\Topic practice\\Aggregate supply worksheet.pdf").category).toBe("workbook");
  });

  it("leaves out student work, tools, old Word files and shortcuts", () => {
    expect(planFile("Student work\\Student 99 - test answer (invented).docx").skip).toMatch(/student work/i);
    expect(planFile("Online portal\\src\\app.mjs").skip).toMatch(/not a subject folder/i);
    expect(planFile("Business Management\\Business management Text books\\BM material\\Mktg\\product life cycle\\product life cycle stages.doc").skip).toMatch(/\.docx/);
    expect(planFile("Business Management\\Business management Text books\\BM material\\Mktg\\work sheets\\Brother iPrint&Scan.lnk").skip).toBeTruthy();
    expect(planFile("Past papers tracker.xlsx").skip).toBeTruthy();
  });
});
