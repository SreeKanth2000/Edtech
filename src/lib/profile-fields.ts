import { z } from "zod";
import { toE164India } from "@/lib/phone";

/** Syllabus choices (the qualifications the academy teaches, plus Other). */
export const SYLLABUSES = [
  { value: "ibdp", label: "IB Diploma (IBDP)" },
  { value: "igcse", label: "Cambridge IGCSE" },
  { value: "a-level", label: "Cambridge AS & A Level" },
  { value: "other", label: "Other" },
] as const;

export const GRADES = ["Grade 8", "Grade 9", "Grade 10", "Grade 11", "Grade 12", "Other"] as const;

/** A 10-digit Indian mobile number, stored as +91XXXXXXXXXX. */
const indianMobile = (message: string) =>
  z.string().transform((v, ctx) => {
    const e164 = toE164India(v);
    if (!e164) ctx.addIssue({ code: "custom", message });
    return e164 ?? "";
  });

/** The personal details asked at sign-up and on the Profile page (same rules in both). */
export const detailsSchema = z.object({
  firstName: z.string().trim().min(1, "Enter your first name").max(50, "First name is too long"),
  lastName: z.string().trim().min(1, "Enter your last name").max(50, "Last name is too long"),
  mobile: indianMobile("Enter a valid 10-digit Indian mobile number"),
  schoolName: z.string().trim().min(2, "Enter your school's name").max(120, "School name is too long"),
  grade: z.enum(GRADES, { error: "Choose a class / grade" }),
  syllabus: z.enum(SYLLABUSES.map((s) => s.value) as ["ibdp", "igcse", "a-level", "other"], { error: "Choose a syllabus" }),
  city: z.string().trim().min(2, "Enter your city").max(80, "City name is too long"),
});

export type Details = z.infer<typeof detailsSchema>;

/** Students also give a parent or guardian's mobile number. */
export const studentDetailsSchema = detailsSchema.extend({
  parentMobile: indianMobile("Enter a valid 10-digit mobile number for your parent or guardian"),
});

/** "+919876543210" -> "98765 43210" for an input field. */
export function mobileForInput(e164: string | null | undefined) {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164 ?? "");
  return m ? `${m[1]} ${m[2]}` : "";
}
