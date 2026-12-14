import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "../app/api/technical/factory-progress/[orderId]/route";
import { technicalFactoryPreview } from "./factory-progress";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), visible: vi.fn(), ticket: vi.fn() }));
vi.mock("@/lib/server-access", () => ({
  requirePermissionAccess: mocks.guard,
  getHttpStatus: (error: { status?: number }) => error?.status ?? 500,
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => {
    const client = { from: () => client, select: () => client, eq: () => client, is: () => client, maybeSingle: mocks.visible };
    return client;
  },
}));
const orderId = "aaaaaaaa-1234-5678-9910-000000000001";
function read() {
  return GET(new Request("https://example.invalid"), { params: Promise.resolve({ orderId }) });
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", technicalFactoryPreview);
  mocks.guard.mockResolvedValue({ profile: { company_id: "empresa" }, admin: { rpc: mocks.ticket } });
  mocks.visible.mockResolvedValue({ data: { id: orderId }, error: null });
  mocks.ticket.mockResolvedValue({ data: { state: "issued", payload: "pedido", signature: "assinatura", apiKey: "publica" } });
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

it("exige a permissão de consultar PRODs antes de consultar a fábrica", async () => {
  mocks.guard.mockRejectedValue({ status: 403 });
  expect((await read()).status).toBe(403);
  expect(mocks.guard).toHaveBeenCalledWith("technical.prods.view");
  expect(mocks.visible).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
it("uma ordem fora do alcance do usuário não gera uma consulta à Produção", async () => {
  mocks.visible.mockResolvedValue({ data: null });
  expect((await read()).status).toBe(404);
  expect(mocks.ticket).not.toHaveBeenCalled();
});
it("preserva o recebimento pendente sem apresentar quantidades zeradas", async () => {
  mocks.ticket.mockResolvedValue({ data: { state: "not_sent" } });
  expect(await (await read()).json()).toEqual({ state: "not_sent" });
  expect(fetch).not.toHaveBeenCalled();
});
it("devolve a contagem recebida da Produção sem credenciais ou cache", async () => {
  const summary = { state: "linked", total: 3, manufactured: 2, shipped: 1, pieces: [] };
  vi.mocked(fetch).mockResolvedValue(Response.json(summary));
  const r = await read();
  expect(r.headers.get("cache-control")).toMatch(/no-store/);
  expect(await r.json()).toEqual(summary);
  expect(mocks.ticket).toHaveBeenCalledWith("technical_factory_progress_ticket", { p_order: orderId, p_company: "empresa" });
});
it("informa a indisponibilidade quando a Produção não puder responder", async () => {
  vi.mocked(fetch).mockRejectedValue(new Error("timeout"));
  const r = await read();
  expect(r.status).toBe(503);
  expect(await r.json()).toEqual({ state: "unavailable" });
});
