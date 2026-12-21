import { NextRequest, NextResponse } from "next/server";
import {
  BEP_DITTA,
  BepValidationError,
  ORE_CAUSALE_DEFAULT,
  ORE_CONTO_DESTINAZIONE_DEFAULT,
  ORE_CONTO_ORIGINE_DEFAULT,
  ORE_COSTO_ORARIO_DEFAULT,
  ORE_PDC_DEFAULT,
  createVersamento,
  listEmployees,
  listGenericActivities,
  listProjectActivities,
  listVersamenti,
  listWbsStructure,
} from "@/lib/bepWater";

export const dynamic = "force-dynamic";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export async function GET(request: NextRequest) {
  try {
    const codProg = request.nextUrl.searchParams.get("codProg")?.trim() ?? "";
    if (!codProg) {
      return NextResponse.json({ error: "Parametro codProg mancante" }, { status: 400 });
    }

    const [dipendenti, wbsStructure, attivita, attivitaGeneriche, versamenti] = await Promise.all([
      listEmployees(),
      listWbsStructure(codProg),
      listProjectActivities(codProg),
      listGenericActivities(),
      listVersamenti(codProg),
    ]);

    const perNodo = new Map<string, { codNodo: string; ore: number; oreOrd: number; oreStraord: number; importo: number }>();
    const perDipendente = new Map<string, { codDip: string; dipendente: string; ore: number; importo: number }>();
    let oreOrd = 0;
    let oreStraord = 0;
    let importo = 0;

    for (const versamento of versamenti) {
      const ord = versamento.oreOrd + versamento.minOrd / 60 + versamento.secOrd / 3600;
      const straord = versamento.oreStraord + versamento.minStraord / 60 + versamento.secStraord / 3600;
      oreOrd += ord;
      oreStraord += straord;
      importo += versamento.importo;

      const nodoKey = versamento.codNodo;
      const nodoCurrent = perNodo.get(nodoKey) ?? {
        codNodo: nodoKey,
        ore: 0,
        oreOrd: 0,
        oreStraord: 0,
        importo: 0,
      };
      nodoCurrent.ore = round2(nodoCurrent.ore + versamento.oreTotali);
      nodoCurrent.oreOrd = round2(nodoCurrent.oreOrd + ord);
      nodoCurrent.oreStraord = round2(nodoCurrent.oreStraord + straord);
      nodoCurrent.importo = round2(nodoCurrent.importo + versamento.importo);
      perNodo.set(nodoKey, nodoCurrent);

      const dipKey = versamento.codDip;
      const dipCurrent = perDipendente.get(dipKey) ?? {
        codDip: dipKey,
        dipendente: versamento.dipendente,
        ore: 0,
        importo: 0,
      };
      dipCurrent.ore = round2(dipCurrent.ore + versamento.oreTotali);
      dipCurrent.importo = round2(dipCurrent.importo + versamento.importo);
      perDipendente.set(dipKey, dipCurrent);
    }

    return NextResponse.json({
      codProg,
      ditta: BEP_DITTA,
      dipendenti,
      nodi: wbsStructure.nodi,
      wbsLinked: wbsStructure.linked,
      attivitaPerNodo: wbsStructure.attivitaPerNodo,
      attivita,
      attivitaGeneriche,
      versamenti,
      perNodo: Array.from(perNodo.values()),
      perDipendente: Array.from(perDipendente.values()),
      totali: {
        count: versamenti.length,
        ore: round2(oreOrd + oreStraord),
        oreOrd: round2(oreOrd),
        oreStraord: round2(oreStraord),
        importo: round2(importo),
      },
      defaults: {
        costoOrario: ORE_COSTO_ORARIO_DEFAULT,
        causale: ORE_CAUSALE_DEFAULT,
        pdc: ORE_PDC_DEFAULT,
        contoOrigine: ORE_CONTO_ORIGINE_DEFAULT,
        contoDestinazione: ORE_CONTO_DESTINAZIONE_DEFAULT,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Errore sconosciuto nella lettura ore" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

    const numero = (value: unknown): number | undefined => {
      if (value === null || value === undefined || value === "") return undefined;
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : undefined;
    };

    const result = await createVersamento({
      codProg: typeof body.codProg === "string" ? body.codProg : "",
      codNodo: typeof body.codNodo === "string" ? body.codNodo : "",
      codAttivita: typeof body.codAttivita === "string" ? body.codAttivita : "",
      codDipendente: typeof body.codDipendente === "string" ? body.codDipendente : "",
      data: typeof body.data === "string" ? body.data : "",
      ore: numero(body.ore) ?? 0,
      costoOrario: numero(body.costoOrario),
      note: typeof body.note === "string" ? body.note : "",
      commessa: typeof body.commessa === "string" ? body.commessa : "",
    });

    return NextResponse.json({ ok: true, versamento: result }, { status: 201 });
  } catch (error) {
    if (error instanceof BepValidationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: 400 });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Errore sconosciuto nel caricamento ore" },
      { status: 500 }
    );
  }
}
