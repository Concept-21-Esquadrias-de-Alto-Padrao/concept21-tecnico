import { describe, expect, it } from "vitest";
import { factoryMessages, factoryProgress, hasPartialDeparture } from "./factory-progress";

describe("andamento físico da PROD", () => {
  it("mantém a saída de um componente sem somar uma peça à expedição", () => {
    const sample = {
      state: "linked", total: 2, manufactured: 2, shipped: 0,
      pieces: [{ code: "QA02", quantity: 2, stage: "Expedição", stageStatus: "aguardando", manufactured: true,
        shipped: 0, trips: [{ number: "ROM-HML", at: "2026-12-14T14:00:00Z", qty: 0, components: [{ name: "Marco", qty: 1 }] }] }],
    };
    expect(factoryProgress.parse(sample)).toEqual(sample);
    expect(hasPartialDeparture(sample.pieces[0])).toBe(true);
    expect(hasPartialDeparture({ ...sample.pieces[0], trips: [] })).toBe(false);
  });
  it("informa o motivo quando não há uma contagem disponível", () => {
    for (const state of ["not_sent", "unlinked", "revision", "historical", "unavailable"] as const) {
      expect(factoryProgress.parse({ state })).toEqual({ state });
      expect(factoryMessages[state]).toBeTruthy();
    }
    expect(factoryProgress.safeParse({ state: "linked" }).success).toBe(false);
  });
});
