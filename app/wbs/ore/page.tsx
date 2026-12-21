"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";

interface Employee {
  codDip: string;
  cognome: string;
  nome: string;
  nomeCompleto: string;
  qualifica: string;
  codQual: string;
  valenza: number;
}

interface CodeLabel {
  cod: string;
  descr: string;
}

interface Versamento {
  id: number;
  dataReg: string;
  codDip: string;
  dipendente: string;
  codNodo: string;
  codAttivita: string;
  oreOrd: number;
  minOrd: number;
  secOrd: number;
  oreStraord: number;
  minStraord: number;
  secStraord: number;
  oreTotali: number;
  costoOrario: number;
  importo: number;
  valuta: string;
  causale: string;
  contoOrigine: string;
  contoDestinazione: string;
  indTipoVers: number;
  commessa: string;
  note: string;
}

interface OrePayload {
  codProg: string;
  dipendenti: Employee[];
  nodi: CodeLabel[];
  wbsLinked: boolean;
  attivitaPerNodo: Record<string, CodeLabel[]>;
  attivita: CodeLabel[];
  attivitaGeneriche: CodeLabel[];
  versamenti: Versamento[];
  perNodo: Array<{ codNodo: string; ore: number; importo: number }>;
  perDipendente: Array<{ codDip: string; dipendente: string; ore: number; importo: number }>;
  totali: { count: number; ore: number; oreOrd: number; oreStraord: number; importo: number };
  defaults: { costoOrario: number; causale: string; pdc: number; contoOrigine: string; contoDestinazione: string };
}

interface ProjectRow {
  codProg?: string;
  descrprog?: string;
  ragsocCg16?: string;
  codCliCg44?: number | string;
}

function todayIsoDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(value);
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2 }).format(value);
}

function formatDate(value: string): string {
  if (!value) return "";
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return value;
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "short" }).format(new Date(parsed));
}

export default function WbsOrePage() {
  const [codProg, setCodProg] = useState("");
  const [paramReady, setParamReady] = useState(false);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [project, setProject] = useState<ProjectRow | null>(null);
  const [oreData, setOreData] = useState<OrePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dipendente, setDipendente] = useState("");
  const [nodo, setNodo] = useState("");
  const [attivita, setAttivita] = useState("");
  const [data, setData] = useState(todayIsoDate());
  const [ore, setOre] = useState("");
  const [costoOrario, setCostoOrario] = useState("10");
  const [note, setNote] = useState("");
  const [commessa, setCommessa] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitOk, setSubmitOk] = useState<string | null>(null);

  useEffect(() => {
    const value = new URL(window.location.href).searchParams.get("codProg")?.trim() ?? "";
    setCodProg(value);
    setParamReady(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/local/progetti?pageSize=500", { headers: { Accept: "application/json" }, cache: "no-store" });
        if (!response.ok) return;
        const payload = await response.json();
        const rows: ProjectRow[] = Array.isArray(payload?.data) ? payload.data : [];
        const sorted = [...rows].sort((a, b) => String(a.codProg ?? "").localeCompare(String(b.codProg ?? ""), "it", { numeric: true }));
        if (!cancelled) setProjects(sorted);
      } catch {
        // il selettore progetti resta vuoto: si può comunque usare il progetto da URL
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadHours = useCallback(async (code: string) => {
    const response = await fetch(`/api/wbs/ore?codProg=${encodeURIComponent(code)}`, { headers: { Accept: "application/json" }, cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload?.error || `Errore ${response.status}`);
    return payload as OrePayload;
  }, []);

  useEffect(() => {
    if (!paramReady) return;
    if (!codProg) {
      setLoading(false);
      setError("Parametro codProg mancante nel link.");
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setOreData(null);
    setProject(null);
    setSubmitError(null);
    setSubmitOk(null);

    (async () => {
      try {
        const [projectResponse, hoursPayload] = await Promise.all([
          fetch(`/api/local/progetti?codProgExact=${encodeURIComponent(codProg)}&pageSize=5`, { headers: { Accept: "application/json" }, cache: "no-store" }),
          loadHours(codProg),
        ]);
        const projectPayload = await projectResponse.json();
        if (!projectResponse.ok) throw new Error(projectPayload?.error || `Errore ${projectResponse.status}`);
        const projectRows: ProjectRow[] = Array.isArray(projectPayload?.data) ? projectPayload.data : [];
        const foundProject = projectRows.find((row) => String(row.codProg ?? "").trim() === codProg) ?? projectRows[0] ?? null;
        if (cancelled) return;
        setProject(foundProject);
        setOreData(hoursPayload);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Errore sconosciuto");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [paramReady, codProg, loadHours]);

  // I nodi proponibili: per i progetti con struttura WBS solo quelli che hanno attività collegate
  const nodeOptions = useMemo<CodeLabel[]>(() => {
    if (!oreData) return [];
    if (!oreData.wbsLinked) return oreData.nodi;
    return oreData.nodi.filter((item) => (oreData.attivitaPerNodo?.[item.cod]?.length ?? 0) > 0);
  }, [oreData]);

  // Valori di default del form quando arrivano i dati
  useEffect(() => {
    if (!oreData) return;
    setDipendente((prev) => prev || oreData.dipendenti.find((item) => item.codDip.length > 0)?.codDip || "");
    setNodo((prev) => {
      if (prev) return prev;
      // Predefinito: il nodo trasversale "Ore di lavoro" (creato su tutti i progetti), se presente
      const oreNode = nodeOptions.find((item) => item.cod === "ORE_LAVORO");
      return oreNode?.cod || nodeOptions[0]?.cod || oreData.nodi[0]?.cod || "";
    });
    setCostoOrario((prev) => (prev === "" ? String(oreData.defaults?.costoOrario ?? 10) : prev));
  }, [oreData, nodeOptions]);

  const nodeActivities = useMemo<CodeLabel[]>(() => {
    if (!oreData) return [];
    if (oreData.wbsLinked) return oreData.attivitaPerNodo?.[nodo] ?? [];
    // Progetti senza struttura WBS (PD0G/PD0H): si usano le attività di progetto o le attività generiche (PD66)
    const combined: CodeLabel[] = [];
    const seen = new Set<string>();
    for (const item of [...(oreData.attivita ?? []), ...(oreData.attivitaGeneriche ?? [])]) {
      if (seen.has(item.cod)) continue;
      seen.add(item.cod);
      combined.push(item);
    }
    return combined;
  }, [oreData, nodo]);

  // L'attività deve essere una di quelle collegate al nodo scelto nel piano WBS del gestionale
  useEffect(() => {
    setAttivita((prev) => (nodeActivities.some((item) => item.cod === prev) ? prev : nodeActivities[0]?.cod ?? ""));
  }, [nodeActivities]);

  const selectedEmployee = useMemo(
    () => oreData?.dipendenti.find((item) => item.codDip === dipendente) ?? null,
    [oreData, dipendente]
  );

  const computedImporto = useMemo(() => {
    const oreNum = Number(ore);
    const costoNum = Number(costoOrario);
    if (!Number.isFinite(oreNum) || !Number.isFinite(costoNum) || oreNum <= 0 || costoNum < 0) return 0;
    return oreNum * costoNum;
  }, [ore, costoOrario]);

  const handleProjectChange = (nextCodProg: string) => {
    if (!nextCodProg) return;
    window.location.href = `/wbs/ore?codProg=${encodeURIComponent(nextCodProg)}`;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    setSubmitOk(null);

    const oreNum = Number(ore);
    if (!Number.isFinite(oreNum) || oreNum <= 0) {
      setSubmitError("Inserire un numero di ore maggiore di zero.");
      return;
    }
    if (!dipendente) {
      setSubmitError("Selezionare un dipendente.");
      return;
    }
    if (!nodo) {
      setSubmitError("Selezionare un nodo WBS.");
      return;
    }
    if (!attivita) {
      setSubmitError("Selezionare un'attività.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/wbs/ore", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          codProg,
          codNodo: nodo,
          codAttivita: attivita,
          codDipendente: dipendente,
          data,
          ore: oreNum,
          costoOrario: Number(costoOrario),
          note,
          commessa,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || `Errore ${response.status}`);
      setSubmitOk(
        `Ore registrate — versamento #${payload.versamento.id}: ${payload.versamento.oreOrd} h ${payload.versamento.minOrd} min, ${formatMoney(payload.versamento.importo)}, causale ${payload.versamento.causale}.`
      );
      setOre("");
      setNote("");
      const refreshed = await loadHours(codProg);
      setOreData(refreshed);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Errore sconosciuto");
    } finally {
      setSubmitting(false);
    }
  };

  const projectLabel = project
    ? `${String(project.codProg ?? "").trim()} — ${String(project.descrprog ?? "").trim()}`
    : codProg || "—";

  return (
    <main className="min-h-screen bg-slate-100 p-2 md:p-4">
      <div className="mx-auto flex min-h-[calc(100vh-1rem)] max-w-[1500px] flex-col overflow-hidden rounded-2xl border border-slate-300 bg-slate-50 shadow-[0_20px_60px_rgba(15,23,42,0.16)] md:min-h-[calc(100vh-2rem)]">
        <header className="border-b border-slate-200 bg-white px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <Link href={codProg ? `/wbs?codProg=${encodeURIComponent(codProg)}` : "/"} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              ← {codProg ? "Vista WBS" : "Explorer"}
            </Link>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-base font-semibold text-slate-900">Versamento ore — {projectLabel}</h1>
              <p className="truncate text-xs text-slate-500">
                {project ? [String(project.ragsocCg16 ?? "").trim(), project.codCliCg44 !== undefined ? `Cliente ${String(project.codCliCg44).trim()}` : ""].filter(Boolean).join(" · ") : "Caricamento..."}
              </p>
            </div>
            <Link href="/" className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              Explorer
            </Link>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <label htmlFor="project-select" className="font-semibold text-slate-700">
              Progetto / Commessa
            </label>
            <select
              id="project-select"
              value={codProg}
              onChange={(event) => handleProjectChange(event.target.value)}
              className="max-w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
            >
              {projects.length === 0 && <option value={codProg}>{codProg}</option>}
              {projects.map((row) => {
                const code = String(row.codProg ?? "").trim();
                return (
                  <option key={code} value={code}>
                    {code} — {String(row.descrprog ?? "").trim()}
                  </option>
                );
              })}
            </select>
            {oreData && (
              <span className="ml-auto">
                {oreData.totali.count} versamenti · <span className="font-semibold text-slate-800">{formatNumber(oreData.totali.ore)} h</span> ·{" "}
                <span className="font-semibold text-slate-800">{formatMoney(oreData.totali.importo)}</span>
              </span>
            )}
          </div>
        </header>

        {loading ? (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-500">Caricamento ore...</div>
        ) : error ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <div className="text-sm font-semibold text-rose-700">{error}</div>
            <Link href="/" className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              Torna all&apos;Explorer
            </Link>
          </div>
        ) : oreData ? (
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-auto p-4 xl:grid-cols-[minmax(0,440px)_minmax(0,1fr)]">
            <section className="self-start rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-900">Nuovo versamento ore</h2>
              <p className="mt-1 text-xs text-slate-500">Commessa/progetto → dipendente. Costo orario predefinito 10 €/h, modificabile.</p>

              <form className="mt-4 space-y-3" onSubmit={handleSubmit}>
                <div>
                  <label htmlFor="dipendente" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Dipendente
                  </label>
                  <select
                    id="dipendente"
                    value={dipendente}
                    onChange={(event) => setDipendente(event.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-800"
                    required
                  >
                    <option value="">— seleziona dipendente —</option>
                    {oreData.dipendenti.map((employee) => (
                      <option key={`${employee.codDip}-${employee.nomeCompleto}`} value={employee.codDip} disabled={employee.codDip.length === 0}>
                        {employee.codDip ? `[${employee.codDip}] ` : "(senza codice) "}
                        {employee.nomeCompleto}
                      </option>
                    ))}
                  </select>
                  {selectedEmployee && (
                    <p className="mt-1 text-[11px] text-slate-400">Qualifica {selectedEmployee.qualifica || "—"} · codice {selectedEmployee.codDip}</p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="nodo" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Nodo WBS
                    </label>
                    <select
                      id="nodo"
                      value={nodo}
                      onChange={(event) => setNodo(event.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-800"
                      required
                    >
                      <option value="">— seleziona nodo —</option>
                      {nodeOptions.map((item) => (
                        <option key={item.cod} value={item.cod}>
                          {item.cod} — {item.descr}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="attivita" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Attività
                    </label>
                    <select
                      id="attivita"
                      value={attivita}
                      onChange={(event) => setAttivita(event.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-800"
                      required
                    >
                      {nodeActivities.length === 0 && <option value="">— nessuna attività WBS per il nodo —</option>}
                      {nodeActivities.map((item) => (
                        <option key={`node-${item.cod}`} value={item.cod}>
                          {item.cod} — {item.descr}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[10px] leading-snug text-slate-400">
                      Attività collegate al nodo WBS nel piano del gestionale
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="data" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Data
                    </label>
                    <input
                      id="data"
                      type="date"
                      value={data}
                      onChange={(event) => setData(event.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-800"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="ore" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Ore (decimali)
                    </label>
                    <input
                      id="ore"
                      type="number"
                      min="0.25"
                      step="0.25"
                      value={ore}
                      onChange={(event) => setOre(event.target.value)}
                      placeholder="es. 7.5"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-800"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="costo" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Costo €/h
                    </label>
                    <input
                      id="costo"
                      type="number"
                      min="0"
                      step="0.5"
                      value={costoOrario}
                      onChange={(event) => setCostoOrario(event.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-800"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="commessa" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Commessa (opzionale)
                    </label>
                    <input
                      id="commessa"
                      type="text"
                      value={commessa}
                      onChange={(event) => setCommessa(event.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-800"
                    />
                  </div>
                  <div>
                    <label htmlFor="note" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Note
                    </label>
                    <input
                      id="note"
                      type="text"
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-800"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  Importo calcolato: <span className="font-mono font-semibold text-slate-900">{formatMoney(computedImporto)}</span>
                  <div className="mt-1 text-[11px] text-slate-400">
                    Contabilizzazione automatica: causale {oreData.defaults.causale} · PDC {oreData.defaults.pdc} · conto origine {oreData.defaults.contoOrigine} → conto destinazione {oreData.defaults.contoDestinazione} (stessi codici anche per VDS)
                  </div>
                </div>

                {submitError && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{submitError}</div>
                )}
                {submitOk && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{submitOk}</div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-slate-900 px-3 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? "Registrazione in corso..." : "Registra ore"}
                </button>
              </form>
            </section>

            <section className="min-w-0 space-y-4">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                  <div className="text-[11px] uppercase tracking-wide text-slate-400">Versamenti</div>
                  <div className="mt-1 font-mono text-xl font-semibold text-slate-900">{oreData.totali.count}</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                  <div className="text-[11px] uppercase tracking-wide text-slate-400">Ore totali</div>
                  <div className="mt-1 font-mono text-xl font-semibold text-slate-900">{formatNumber(oreData.totali.ore)} h</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                  <div className="text-[11px] uppercase tracking-wide text-slate-400">Ore straordinarie</div>
                  <div className="mt-1 font-mono text-xl font-semibold text-slate-900">{formatNumber(oreData.totali.oreStraord)} h</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                  <div className="text-[11px] uppercase tracking-wide text-slate-400">Importo totale</div>
                  <div className="mt-1 font-mono text-xl font-semibold text-slate-900">{formatMoney(oreData.totali.importo)}</div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <h2 className="text-sm font-semibold text-slate-900">Ore per dipendente</h2>
                {oreData.perDipendente.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">Nessun versamento registrato per questo progetto.</p>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {oreData.perDipendente.map((item) => (
                      <span key={item.codDip} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-700">
                        <span className="font-semibold">[{item.codDip}]</span> {item.dipendente} · {formatNumber(item.ore)} h · {formatMoney(item.importo)}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <h2 className="text-sm font-semibold text-slate-900">Versamenti registrati</h2>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[860px] border-separate border-spacing-0 text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-left text-[10px] uppercase tracking-wide text-slate-600">
                        <th className="border-b border-r border-slate-200 px-2 py-1.5">ID</th>
                        <th className="border-b border-r border-slate-200 px-2 py-1.5">Data</th>
                        <th className="border-b border-r border-slate-200 px-2 py-1.5">Dipendente</th>
                        <th className="border-b border-r border-slate-200 px-2 py-1.5">Nodo WBS</th>
                        <th className="border-b border-r border-slate-200 px-2 py-1.5">Attività</th>
                        <th className="border-b border-r border-slate-200 px-2 py-1.5 text-right">Ore</th>
                        <th className="border-b border-r border-slate-200 px-2 py-1.5 text-right">Costo €/h</th>
                        <th className="border-b border-r border-slate-200 px-2 py-1.5 text-right">Importo</th>
                        <th className="border-b border-r border-slate-200 px-2 py-1.5">Causale / conti</th>
                        <th className="border-b border-slate-200 px-2 py-1.5">Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {oreData.versamenti.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="px-3 py-6 text-center text-slate-500">
                            Nessun versamento presente. Compila il form per registrare le ore.
                          </td>
                        </tr>
                      ) : (
                        oreData.versamenti.map((row) => (
                          <tr key={row.id} className="bg-white">
                            <td className="border-b border-r border-slate-200 px-2 py-1.5 font-mono">{row.id}</td>
                            <td className="border-b border-r border-slate-200 px-2 py-1.5">{formatDate(row.dataReg)}</td>
                            <td className="border-b border-r border-slate-200 px-2 py-1.5">
                              <span className="font-mono text-slate-500">[{row.codDip}]</span> {row.dipendente}
                            </td>
                            <td className="border-b border-r border-slate-200 px-2 py-1.5 font-mono">{row.codNodo}</td>
                            <td className="border-b border-r border-slate-200 px-2 py-1.5 font-mono">{row.codAttivita}</td>
                            <td className="border-b border-r border-slate-200 px-2 py-1.5 text-right font-mono">{formatNumber(row.oreTotali)}</td>
                            <td className="border-b border-r border-slate-200 px-2 py-1.5 text-right font-mono">{formatNumber(row.costoOrario)}</td>
                            <td className="border-b border-r border-slate-200 px-2 py-1.5 text-right font-mono">{formatMoney(row.importo)}</td>
                            <td className="border-b border-r border-slate-200 px-2 py-1.5 font-mono text-[10px]">
                              {row.causale || "—"} · {row.contoOrigine || "—"} → {row.contoDestinazione || "—"}
                            </td>
                            <td className="border-b border-slate-200 px-2 py-1.5">{row.note || ""}{row.commessa ? ` · Commessa ${row.commessa}` : ""}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </div>
        ) : null}
      </div>
    </main>
  );
}
