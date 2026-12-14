import { z } from "zod";
import { factoryProgress, factoryProgressSource, type FactoryProgress } from "@/lib/factory-progress";
import { getHttpStatus, requirePermissionAccess } from "@/lib/server-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ticketSchema = z.object({ state: z.literal("issued"), payload: z.string(), signature: z.string(), apiKey: z.string() });

function respond(result: FactoryProgress, status = 200) {
  return Response.json(result, { status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } });
}

export async function GET(_request: Request, {params}: {params: Promise<{orderId: string}>}) {
  const source = factoryProgressSource(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const environment = process.env.VERCEL_ENV === "production" ? "production" : "preview";
  if (source?.environment !== environment) return respond({ state: "not_visible" }, 404);
  const { orderId } = await params;
  if (!z.string().regex(/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i).safeParse(orderId).success) {
    return respond({ state: "not_visible" }, 404);
  }
  try {
    const { admin, profile } = await requirePermissionAccess("technical.prods.view");
    const scoped = await createSupabaseServerClient();
    const order = await scoped.from("technical_prod_batches").select("id")
      .eq("company_id", profile.company_id).eq("id", orderId).is("deleted_at", null).maybeSingle();
    if (order.error) throw order.error;
    if (!order.data) return respond({ state: "not_visible" }, 404);
    const result = await admin.rpc("technical_factory_progress_ticket", { p_company: profile.company_id, p_order: orderId });
    if (result.error) throw result.error;
    if (result.data?.state === "not_sent") return respond({ state: "not_sent" });
    if (result.data?.state === "not_visible") return respond({ state: "not_visible" }, 404);
    const ticket = ticketSchema.parse(result.data);
    const response = await fetch(source.origin + "/rest/v1/rpc/production_read_factory_progress", {
      method: "POST", headers: { apikey: ticket.apiKey, "Content-Type": "application/json" },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(7000),
      body: JSON.stringify({ p_payload: ticket.payload, p_signature: ticket.signature }),
    });
    if (!response.ok) return respond({ state: "unavailable" }, 503);
    return respond(factoryProgress.parse(await response.json()));
  } catch (error) {
    const status = getHttpStatus(error);
    if (status === 401 || status === 403) return respond({ state: "forbidden" }, status);
    return respond({ state: "unavailable" }, 503);
  }
}
