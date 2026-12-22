import { expect, test } from "vitest";
import { hashPassword as ba, verifyPassword as baV } from "@better-auth/utils/password";
import { hashPassword, verifyPassword } from "@/lib/auth-core/password";
test("native and better-auth hashes interoperate", async () => {
  const h1 = await hashPassword("Secret-123!");
  expect(await baV(h1, "Secret-123!")).toBe(true);
  const h2 = await ba("Secret-123!");
  expect(await verifyPassword({ hash: h2, password: "Secret-123!" })).toBe(true);
  expect(await verifyPassword({ hash: h2, password: "wrong" })).toBe(false);
});
