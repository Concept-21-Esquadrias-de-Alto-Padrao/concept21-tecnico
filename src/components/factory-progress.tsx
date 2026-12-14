"use client";

import { useEffect, useState } from "react";
import { factoryMessages, factoryProgress, hasPartialDeparture, type FactoryProgress } from "@/lib/factory-progress";

const departureDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short" });
const stageLabels: Record<string, string> = {
  aguardando: "Aguardando", pendente: "Pendente", em_andamento: "Em andamento", em_execucao: "Em execução",
  em_producao: "Em produção", pausada: "Pausada", bloqueada: "Bloqueada", concluida: "Concluída",
  concluida_parcialmente: "Concluída parcialmente", com_pendencia: "Com pendência",
  nao_iniciada: "Não iniciada", nao_aplicavel: "Não aplicável", arquivada: "Arquivada", sem_apontamento: "Sem apontamento",
};

export function FactoryProgressPanel({orderId}: {orderId: string}) {
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<FactoryProgress | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      try {
        const response = await fetch("/api/technical/factory-progress/" + encodeURIComponent(orderId), {
          cache: "no-store", signal: controller.signal,
        });
        const parsed = response.status === 401 || response.status === 403
          ? { state: "forbidden" as const }
          : factoryProgress.parse(await response.json());
        if (!controller.signal.aborted) setData(parsed);
      } catch {
        if (!controller.signal.aborted) setData({ state: "unavailable" });
      }
    }
    void read();
    return () => controller.abort();
  }, [attempt, orderId]);

  return <section className="mb-6 rounded-xl border border-border p-4" aria-labelledby="factory-heading">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 id="factory-heading" className="text-lg font-semibold">Andamento da fábrica</h3>
      <button type="button" className="min-h-11 rounded-lg border border-border px-3 text-sm" disabled={data === null}
        onClick={() => { setData(null); setAttempt(previous => previous + 1); }}>Atualizar</button>
    </div>
    <div aria-live="polite" aria-busy={data === null}>
      {data === null ? <p className="mt-3 text-sm">Consultando a Produção…</p>
        : data.state !== "linked" ? <p className="mt-3 text-sm">{factoryMessages[data.state]}</p>
        : <>
          <dl className="my-4 grid grid-cols-3 gap-2">
            {([["Peças da PROD", data.total], ["Fabricadas", data.manufactured], ["Expedidas", data.shipped]] as const)
              .map(([label, value]) => <div key={label} className="rounded-lg bg-slate-50 p-3">
                <dt className="text-sm">{label}</dt><dd className="mt-1 text-2xl font-semibold">{value}</dd>
              </div>)}
          </dl>
          {data.pieces.length > 0 ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <caption className="sr-only">Andamento e saídas físicas por peça</caption>
            <thead className="border-b border-border"><tr>
              {["Peça", "Etapa atual", "Fabricadas", "Expedidas", "Saídas por romaneio"].map(label => <th className="p-2" scope="col" key={label}>{label}</th>)}
            </tr></thead><tbody>{data.pieces.map((p, i) => <tr key={p.code + i} className="border-b border-border align-top">
              <th className="p-2" scope="row">{p.code}</th>
              <td className="p-2">{p.stage}<span className="block text-xs text-muted-foreground">{hasPartialDeparture(p) ? "Saída parcial confirmada" : stageLabels[p.stageStatus] ?? p.stageStatus.replaceAll("_", " ")}</span></td>
              <td className="p-2">{p.manufactured ? p.quantity : 0} de {p.quantity}</td>
              <td className="p-2">{p.shipped} de {p.quantity}</td>
              <td className="p-2">{p.trips.length === 0 ? "Sem saída confirmada" : <ul className="space-y-2">{p.trips.map(t =>
                <li key={t.number}><span className="font-medium">{t.number}</span> · {departureDate.format(new Date(t.at))}
                  <span className="block">{t.qty > 0 ? t.qty + (t.qty === 1 ? " peça completa" : " peças completas") : "Saída parcial de componentes"}</span>
                  {t.components.map(c => (t.qty === 0 || c.name !== "Peça completa") && <span className="block text-muted-foreground" key={c.name}>{c.name} × {c.qty}</span>)}
                </li>)}</ul>}</td>
            </tr>)}</tbody>
          </table></div> : <p className="text-sm">Esta PROD ainda não tem peças ativas.</p>}
        </>}
    </div>
  </section>;
}
