import { afterEach, describe, expect, it, vi } from "vitest";
import { parseAccountRoles, setAccountRole } from "@/lib/admin-account-roles";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

afterEach(() => { vi.restoreAllMocks(); rpc.mockReset(); });
describe("envoi confirmé des rôles", () => {
  it("transmet le rôle choisi, les anciens rôles et le motif sans modifier la session", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await setAccountRole("target", "admin", parseAccountRoles("household"), "  Validation  ");
    expect(rpc).toHaveBeenCalledWith("admin_set_account_role", {
      _id: "target", _role: "admin", _expected_roles: ["household"], _reason: "Validation",
    });
  });
  it("refuse hors connexion sans envoyer ni mettre le changement en attente", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await expect(setAccountRole("target", "company", ["household"], "Validation")).rejects.toThrow("connexion");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("ne présente pas une fonction SQL manquante comme un succès", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Function missing" } });
    await expect(setAccountRole("target", "admin", ["household"], "Validation")).rejects.toThrow("non activée");
  });
});