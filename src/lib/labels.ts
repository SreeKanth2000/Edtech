/** Plain-English words for stored status values, so no page shows "draft" or "no_text". */
const STATUS: Record<string, string> = {
  draft: "Draft",
  review: "In review",
  published: "Published",
  archived: "Archived",
  paid: "Paid",
  created: "Awaiting payment",
  pending: "Pending",
  failed: "Failed",
  refunded: "Refunded",
  open: "Waiting",
  answered: "Answered",
  closed: "Closed",
  uploading: "Uploading",
  processing: "Reading",
  ready: "Ready",
  no_text: "No text found",
  student: "Student",
  teacher: "Teacher",
  admin: "Admin",
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
  mcq: "Multiple choice",
  short_answer: "Short answer",
  long_answer: "Long answer",
  true_false: "True or false",
};

export function statusLabel(value: string | null | undefined): string {
  if (!value) return "";
  return STATUS[value] ?? value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ");
}
