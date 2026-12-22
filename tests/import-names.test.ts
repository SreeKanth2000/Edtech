import { describe, expect, it } from "vitest";
import { parseBookName } from "@/lib/resources/import-names";

describe("parseBookName", () => {
  it("reads subject, series, authors, edition and publisher", () => {
    const p = parseBookName("Economics - Course Companion - Jocelyn Blink and Ian Dorton - Third Edition - Oxford 2020.pdf");
    expect(p).toMatchObject({ subject: "economics", level: null, category: "textbook", edition: 3, publisher: "Oxford", year: 2020 });
    expect(p.authors).toEqual(["Jocelyn Blink", "Ian Dorton"]);
    expect(p.title).toBe("IB Economics Course Companion (3rd ed.) · Blink & Dorton, Oxford 2020");
    expect(p.fileName).toBe("ib-economics_course-companion_blink-dorton_oxford-2020_3e.pdf");
  });

  it("labels answers, workbooks, exam practice, revision and guides", () => {
    expect(parseBookName("Business Management - ANSWERS - Study and Revision Guide - Paul Hoang - Hodder 2016.pdf").category).toBe("answers");
    expect(parseBookName("IB Business Management - Paper 1 Questions and Answers Pack (April 2022) - Jeremy Lai - DS Education 2022.pdf").category).toBe("exam_practice");
    expect(parseBookName("Economics Workbook - Paul Hoang - IBID 2013.pdf").category).toBe("workbook");
    expect(parseBookName("Economics - ESSENTIALS - David Finamore - Pearson 2014.pdf")).toMatchObject({ category: "revision", series: "Essentials" });
    expect(parseBookName("Quantitative Economics - Guide - Ian Dorton and Jocelyn Blink  - 2013.pdf")).toMatchObject({ category: "study_guide", series: "Quantitative Guide", publisher: "", year: 2013 });
  });

  it("reads SL/HL, including Paper 3 packs, and ignores 'SL and HL'", () => {
    expect(parseBookName("Economics HL - Study Guide - Joule Painter - Second Edition - IB Academy 2018 [ib.academy].pdf")).toMatchObject({ level: "HL", publisher: "IB Academy" });
    expect(parseBookName("Business Management SL - Study Guide - Miloš Drezga and Bella Kelly - Third Edition - IB Academy 2020 [ib.academy].pdf").level).toBe("SL");
    expect(parseBookName("IB Economics SL and HL - Jason Welker - The Economics Classroom 2018.pdf").level).toBeNull();
    expect(parseBookName("Paper 3 - 55 Quantitative Worksheets Pack.pdf")).toMatchObject({ subject: "economics", level: "HL", category: "exam_practice", year: null });
  });

  it("repairs a mangled é and drops notes like '(ugly ebook)'", () => {
    const p = parseBookName("Business Management - Course Companion - Lomin\u201a, Muchena and Pierce - Oxford 2022.pdf");
    expect(p.authors[0]).toBe("Lominé");
    expect(p.fileName).toBe("ib-business-management_course-companion_lomine-muchena-pierce_oxford-2022.pdf");
    expect(parseBookName("Economics (ugly ebook) - Ellie Tragakes - Third Edition - Cambridge 2020.pdf").title).toBe("IB Economics (3rd ed.) · Tragakes, Cambridge 2020");
  });
});
