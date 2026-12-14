import { z } from "zod";

export function factoryProgressSource(technicalUrl: string | undefined) {
  switch (technicalUrl?.trim().replace(/\/$/, "")) {
    case "https://jothuhbhlnazyobobtnn.supabase.co":
      return { origin: "https://loqmvdiegizwmpzjthhm.supabase.co", environment: "production" } as const;
    case "https://rnuanogfbhhphnnqxugf.supabase.co":
      return { origin: "https://wtwypcjpnvedpbaluzzr.supabase.co", environment: "preview" } as const;
    default:
      return null;
  }
}

export const factoryMessages = {
  not_sent: "A ordem ainda aguarda envio à Produção.",
  unlinked: "A Produção ainda não vinculou esta ordem a uma PROD.",
  revision: "A Produção ainda precisa conferir o vínculo desta revisão.",
  historical: "A PROD vinculada está arquivada no histórico da Produção.",
  cancelled: "A PROD vinculada foi cancelada na Produção.",
  not_visible: "Esta ordem está indisponível para consulta.",
  unavailable: "Não foi possível consultar a Produção. Tente atualizar em instantes.",
  forbidden: "Seu acesso não permite consultar o andamento desta ordem.",
} as const;

const count = z.number().int().nonnegative();
const trip = z.object({
  number: z.string(), at: z.string(), qty: count,
  components: z.array(z.object({ name: z.string(), qty: z.number().positive() })),
});
const piece = z.object({
  code: z.string(), quantity: count, stage: z.string(), stageStatus: z.string(),
  manufactured: z.boolean(), shipped: count, trips: z.array(trip),
});
export const factoryProgress = z.union([
  z.object({ state: z.literal("linked"), total: count, manufactured: count, shipped: count, pieces: z.array(piece) }),
  z.object({ state: z.enum(Object.keys(factoryMessages) as [keyof typeof factoryMessages, ...(keyof typeof factoryMessages)[]]) }),
]);
export type FactoryProgress = z.infer<typeof factoryProgress>;

export function hasPartialDeparture(row: Pick<z.infer<typeof piece>, "stage" | "shipped" | "quantity" | "trips">) {
  return row.stage === "Expedição" && row.shipped < row.quantity && row.trips.length > 0;
}
