import { describe, expect, it } from "vitest";
import { validateStatusChange } from "@/lib/admin-account-status";
describe("décisions de compte", () => {
  it("refuse sa propre suspension", () => expect(validateStatusChange("admin", "admin", "active", "suspended", "Signalement")).toContain("autre administrateur"));
  it("refuse la réactivation après anonymisation", () => expect(validateStatusChange("admin", "target", "anonymized", "active", "Correction")).toContain("ne peut pas"));
  it("exige un motif de 3 à 300 caractères", () => {
    for (const reason of ["ab", "x".repeat(301)]) expect(validateStatusChange("admin", "target", "active", "suspended", reason)).toContain("3 à 300");
    for (const reason of ["abc", "x".repeat(300)]) expect(validateStatusChange("admin", "target", "active", "suspended", reason)).toBeNull();
  });
});