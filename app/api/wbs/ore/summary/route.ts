import { NextResponse } from "next/server";
import { getOreSummary } from "@/lib/bepWater";

export const dynamic = "force-dynamic";

/** Riepilogo ore/importo per progetto e per progetto+nodo (per l'Explorer Progetti). */
export async function GET() {
  try {
    return NextResponse.json(await getOreSummary());
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Errore nella lettura del riepilogo ore" },
      { status: 500 }
    );
  }
}
