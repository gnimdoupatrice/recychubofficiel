import { describe, expect, it } from "vitest";
import { cancellationAllowed, cancellationRate, validReason } from "@/lib/cancellation";

describe("annulations ménage", () => {
  it("autorise une déclaration en attente sans date", () => expect(cancellationAllowed("pending", null)).toBe(true));
  it("autorise au-delà de 24 heures", () => expect(cancellationAllowed("scheduled", "2026-12-04", Date.parse("2026-12-02T23:59:59Z"))).toBe(true));
  it("bloque exactement à 24 heures et après", () => {
    expect(cancellationAllowed("scheduled", "2026-12-04", Date.parse("2026-12-03T00:00:00Z"))).toBe(false);
    expect(cancellationAllowed("scheduled", "2026-12-04", Date.parse("2026-12-04T08:00:00Z"))).toBe(false);
  });
  it("bloque les statuts terminaux et une programmation sans date", () => {
    expect(cancellationAllowed("collected", null)).toBe(false);
    expect(cancellationAllowed("cancelled", null)).toBe(false);
    expect(cancellationAllowed("scheduled", null)).toBe(false);
  });
  it("exige une précision pour autre motif", () => {
    expect(validReason("other", "  ")).toBe(false);
    expect(validReason("other", "Je dois me déplacer")).toBe(true);
  });
  it("accepte les motifs rapides et refuse les motifs inconnus", () => {
    expect(validReason("waiting_too_long", "")).toBe(true);
    expect(validReason("unknown", "texte")).toBe(false);
  });
  it("valide séparément les motifs terrain", () => {
    expect(validReason("absent", "", true)).toBe(true);
    expect(validReason("absent", "")).toBe(false);
  });
  it("calcule le taux sur toutes les déclarations, sans division par zéro", () => {
    expect(cancellationRate(2, 8)).toBe(25);
    expect(cancellationRate(0, 0)).toBe(0);
  });
});