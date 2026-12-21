"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import Link from "next/link";
import { DetailPanel } from "@/components/explorer/DetailPanel";
import type { DetailField, TreeNode } from "@/components/explorer/types";

type Row = Record<string, unknown>;
type SortDirection = "asc" | "desc";
type ColumnKind = "code" | "text" | "date" | "money" | "number" | "percent" | "iva" | "flag";

interface WbsColumn {
  key: string;
  label: string;
  kind: ColumnKind;
  width: number;
  group: string;
  visibleByDefault: boolean;
  total?: boolean;
  align?: "left" | "right";
}

const WBS_COLUMNS: WbsColumn[] = [
  { key: "codNodo", label: "Codice WBS", kind: "code", width: 140, group: "Base", visibleByDefault: true, align: "left" },
  { key: "descr", label: "Descrizione", kind: "text", width: 260, group: "Base", visibleByDefault: true },
  { key: "descrestesa", label: "Descrizione estesa", kind: "text", width: 240, group: "Base", visibleByDefault: true },
  { key: "dittaCg18", label: "Ditta", kind: "number", width: 70, group: "Base", visibleByDefault: true, align: "right" },
  { key: "codProgPd68", label: "Codice progetto", kind: "code", width: 120, group: "Base", visibleByDefault: false },

  { key: "datainizprev", label: "Inizio previsto", kind: "date", width: 115, group: "Date", visibleByDefault: true },
  { key: "datafinprev", label: "Fine previsto", kind: "date", width: 115, group: "Date", visibleByDefault: true },
  { key: "datainizpian", label: "Inizio pianificato", kind: "date", width: 125, group: "Date", visibleByDefault: true },
  { key: "datafinpian", label: "Fine pianificato", kind: "date", width: 125, group: "Date", visibleByDefault: true },
  { key: "datainizeff", label: "Inizio effettivo", kind: "date", width: 120, group: "Date", visibleByDefault: true },
  { key: "datafineff", label: "Fine effettivo", kind: "date", width: 120, group: "Date", visibleByDefault: true },

  { key: "costoprevman", label: "Costo previsto manuale", kind: "money", width: 140, group: "Costi", visibleByDefault: true, total: true, align: "right" },
  { key: "costoprevcalc", label: "Costo previsto calcolato", kind: "money", width: 150, group: "Costi", visibleByDefault: true, total: true, align: "right" },
  { key: "costoeffettivo", label: "Costo effettivo", kind: "money", width: 125, group: "Costi", visibleByDefault: true, total: true, align: "right" },
  { key: "costoordinato", label: "Costo ordinato", kind: "money", width: 125, group: "Costi", visibleByDefault: true, total: true, align: "right" },

  { key: "importo", label: "Importo", kind: "money", width: 115, group: "Importi", visibleByDefault: true, total: true, align: "right" },
  { key: "importoval", label: "Valore", kind: "money", width: 115, group: "Importi", visibleByDefault: true, total: true, align: "right" },
  { key: "impprevcalc", label: "Importo previsto calcolato", kind: "money", width: 160, group: "Importi", visibleByDefault: true, total: true, align: "right" },

  { key: "__oreUomo", label: "Ore uomo", kind: "number", width: 95, group: "Ore", visibleByDefault: true, total: true, align: "right" },
  { key: "__costoOre", label: "Costo ore", kind: "money", width: 120, group: "Ore", visibleByDefault: true, total: true, align: "right" },

  { key: "percmargine", label: "Margine %", kind: "percent", width: 90, group: "Analisi", visibleByDefault: true, align: "right" },
  { key: "duratagg", label: "Durata", kind: "number", width: 85, group: "Analisi", visibleByDefault: true, align: "right" },
  { key: "valutaCg08", label: "Valuta", kind: "text", width: 70, group: "Analisi", visibleByDefault: true },
  { key: "alivaCg28", label: "Aliquota IVA", kind: "iva", width: 95, group: "Analisi", visibleByDefault: true, align: "right" },

  { key: "flgContribprev", label: "Flag contrib. previsto", kind: "flag", width: 140, group: "Flag", visibleByDefault: false },
  { key: "flgContribinteg", label: "Flag contrib. integrato", kind: "flag", width: 150, group: "Flag", visibleByDefault: false },
  { key: "flgIvarid", label: "Flag IVA ridotta", kind: "flag", width: 125, group: "Flag", visibleByDefault: false },
  { key: "flgRitacc", label: "Flag ritenuta a acconto", kind: "flag", width: 155, group: "Flag", visibleByDefault: false },
  { key: "flgEsclscpiede", label: "Flag escl. scorporo piede", kind: "flag", width: 170, group: "Flag", visibleByDefault: false },
  { key: "flgIvacomp", label: "Flag IVA compensi", kind: "flag", width: 135, group: "Flag", visibleByDefault: false },
];

const COLUMN_GROUPS = ["Base", "Date", "Costi", "Importi", "Ore", "Analisi", "Flag"];
const NUMBER_KINDS: ColumnKind[] = ["money", "number", "percent", "iva", "flag"];

function isRecord(value: unknown): value is Row {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const parsed = Number(String(value).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2 }).format(value);
}

function formatDateValue(value: unknown): string {
  const text = asText(value);
  if (!text) return "";
  const parsed = Date.parse(text);
  if (Number.isNaN(parsed)) return text;
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "short" }).format(new Date(parsed));
}

function formatCell(value: unknown, column: WbsColumn): string {
  switch (column.kind) {
    case "date":
      return formatDateValue(value);
    case "money": {
      const number = toNumber(value);
      return number === null ? "" : formatMoney(number);
    }
    case "percent": {
      const number = toNumber(value);
      return number === null ? "" : `${formatNumber(number)} %`;
    }
    case "iva": {
      const text = asText(value);
      const number = toNumber(text);
      return number === null ? text : `${formatNumber(number)} %`;
    }
    case "number": {
      const number = toNumber(value);
      return number === null ? "" : formatNumber(number);
    }
    case "flag": {
      const number = toNumber(value);
      if (number === null) return "";
      return number !== 0 ? "Sì" : "No";
    }
    case "code":
      return asText(value);
    default:
      return asText(value);
  }
}

function compareRows(a: Row, b: Row, column: WbsColumn): number {
  const left = a[column.key];
  const right = b[column.key];

  if (column.kind === "date") {
    const leftTime = left ? Date.parse(String(left)) : Number.NaN;
    const rightTime = right ? Date.parse(String(right)) : Number.NaN;
    const leftValue = Number.isNaN(leftTime) ? Number.POSITIVE_INFINITY : leftTime;
    const rightValue = Number.isNaN(rightTime) ? Number.POSITIVE_INFINITY : rightTime;
    return leftValue - rightValue;
  }

  if (NUMBER_KINDS.includes(column.kind)) {
    const leftValue = toNumber(left);
    const rightValue = toNumber(right);
    if (leftValue === null && rightValue === null) return 0;
    if (leftValue === null) return 1;
    if (rightValue === null) return -1;
    return leftValue - rightValue;
  }

  return asText(left).localeCompare(asText(right), "it", { numeric: true, sensitivity: "base" });
}

function csvEscape(value: string): string {
  if (/[";\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function exportValue(value: unknown, column: WbsColumn): string {
  switch (column.kind) {
    case "money": {
      const number = toNumber(value);
      return number === null ? "" : number.toFixed(2).replace(".", ",");
    }
    case "percent":
    case "iva": {
      const number = toNumber(value);
      return number === null ? "" : String(number).replace(".", ",");
    }
    case "number": {
      const number = toNumber(value);
      return number === null ? "" : String(number).replace(".", ",");
    }
    case "date":
      return formatDateValue(value);
    case "flag": {
      const number = toNumber(value);
      if (number === null) return "";
      return number !== 0 ? "Sì" : "No";
    }
    default:
      return asText(value);
  }
}

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export default function WbsPage() {
  const [codProg, setCodProg] = useState("");
  const [paramReady, setParamReady] = useState(false);
  const [project, setProject] = useState<Row | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: SortDirection } | null>(null);
  const [visibleKeys, setVisibleKeys] = useState<Set<string>>(
    () => new Set(WBS_COLUMNS.filter((column) => column.visibleByDefault).map((column) => column.key))
  );
  const [widths, setWidths] = useState<Record<string, number>>(
    () => Object.fromEntries(WBS_COLUMNS.map((column) => [column.key, column.width])) as Record<string, number>
  );
  const [selectedRow, setSelectedRow] = useState<Row | null>(null);
  const [showColumns, setShowColumns] = useState(false);
  const [exportInfo, setExportInfo] = useState<string | null>(null);
  const [oreByNode, setOreByNode] = useState<Record<string, { ore: number; importo: number }>>({});

  useEffect(() => {
    const value = new URL(window.location.href).searchParams.get("codProg")?.trim() ?? "";
    setCodProg(value);
    setParamReady(true);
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
    setProject(null);
    setSelectedRow(null);
    setSort(null);
    setQuery("");

    (async () => {
      try {
        const response = await fetch(
          `/api/local/progetti?codProgExact=${encodeURIComponent(codProg)}&pageSize=5`,
          { headers: { Accept: "application/json" }, cache: "no-store" }
        );
        const payload = (await response.json()) as { data?: Row[]; error?: string };
        if (!response.ok) {
          throw new Error(payload?.error || `Errore ${response.status}`);
        }
        const rows = Array.isArray(payload?.data) ? payload.data : [];
        const found = rows.find((row) => asText(row.codProg) === codProg) ?? rows[0] ?? null;
        if (!found) {
          throw new Error(`Progetto "${codProg}" non trovato nella cache locale. Esegui una sincronizzazione dei progetti.`);
        }
        if (!cancelled) setProject(found);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Errore sconosciuto");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [paramReady, codProg]);

  useEffect(() => {
    if (!paramReady || !codProg) return;
    let cancelled = false;
    setOreByNode({});
    (async () => {
      try {
        const response = await fetch(`/api/wbs/ore?codProg=${encodeURIComponent(codProg)}`, {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (!response.ok) return;
        const payload = (await response.json()) as {
          perNodo?: Array<{ codNodo?: string; ore?: number; importo?: number }>;
        };
        const map: Record<string, { ore: number; importo: number }> = {};
        for (const item of payload?.perNodo ?? []) {
          map[asText(item.codNodo)] = { ore: Number(item.ore) || 0, importo: Number(item.importo) || 0 };
        }
        if (!cancelled) setOreByNode(map);
      } catch {
        // le ore restano a zero se il DB gestionale non risponde
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [paramReady, codProg]);

  const nodes = useMemo<Row[]>(() => {
    const raw = project?.nodi;
    const list = Array.isArray(raw) ? raw.filter(isRecord) : [];
    return list.map((node) => {
      const summary = oreByNode[asText(node.codNodo)];
      return {
        ...node,
        __oreUomo: summary?.ore ?? 0,
        __costoOre: summary?.importo ?? 0,
      };
    });
  }, [project, oreByNode]);

  const visibleColumns = useMemo(
    () => WBS_COLUMNS.filter((column) => visibleKeys.has(column.key)),
    [visibleKeys]
  );

  const filteredAndSorted = useMemo<Row[]>(() => {
    const normalizedQuery = query.trim().toLowerCase();
    let rows = nodes;

    if (normalizedQuery) {
      rows = rows.filter((row) =>
        WBS_COLUMNS.some((column) => formatCell(row[column.key], column).toLowerCase().includes(normalizedQuery))
      );
    }

    if (sort) {
      const column = WBS_COLUMNS.find((candidate) => candidate.key === sort.key);
      if (column) {
        rows = [...rows].sort((a, b) => compareRows(a, b, column) * (sort.dir === "asc" ? 1 : -1));
      }
    }

    return rows;
  }, [nodes, query, sort]);

  const sumColumns = useCallback((rows: Row[]): Record<string, number> => {
    const output: Record<string, number> = {};
    for (const column of WBS_COLUMNS) {
      if (!column.total) continue;
      output[column.key] = rows.reduce((sum, row) => sum + (toNumber(row[column.key]) ?? 0), 0);
    }
    return output;
  }, []);

  const projectTotals = useMemo(() => sumColumns(nodes), [nodes, sumColumns]);
  const filteredTotals = useMemo(() => sumColumns(filteredAndSorted), [filteredAndSorted, sumColumns]);

  const toggleSort = useCallback((key: string) => {
    setSort((previous) =>
      previous?.key === key
        ? { key, dir: previous.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "asc" }
    );
  }, []);

  const toggleColumn = useCallback((key: string) => {
    if (key === "codNodo") return;
    setVisibleKeys((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const resetColumns = useCallback(() => {
    setVisibleKeys(new Set(WBS_COLUMNS.filter((column) => column.visibleByDefault).map((column) => column.key)));
    setWidths(
      Object.fromEntries(WBS_COLUMNS.map((column) => [column.key, column.width])) as Record<string, number>
    );
  }, []);

  const startResize = useCallback(
    (event: ReactMouseEvent<HTMLSpanElement>, column: WbsColumn) => {
      event.preventDefault();
      event.stopPropagation();
      const startX = event.clientX;
      const startWidth = widths[column.key] ?? column.width;

      const onMove = (moveEvent: MouseEvent) => {
        const nextWidth = Math.min(700, Math.max(56, startWidth + moveEvent.clientX - startX));
        setWidths((previous) => ({ ...previous, [column.key]: nextWidth }));
      };
      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    },
    [widths]
  );

  const exportCsv = useCallback(() => {
    if (!project) return;
    const columns = visibleColumns;
    const lines: string[] = [columns.map((column) => csvEscape(column.label)).join(";")];

    for (const row of filteredAndSorted) {
      lines.push(columns.map((column) => csvEscape(exportValue(row[column.key], column))).join(";"));
    }

    lines.push(
      columns
        .map((column) => {
          if (column.key === "codNodo") return csvEscape(`TOTALE (${filteredAndSorted.length})`);
          if (column.total) return csvEscape(exportValue(filteredTotals[column.key] ?? 0, column));
          return "";
        })
        .join(";")
    );

    const csv = `\uFEFF${lines.join("\r\n")}`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const safeCode = codProg.replace(/[^A-Za-z0-9._-]+/g, "_") || "progetto";
    anchor.href = url;
    anchor.download = `WBS_${safeCode}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExportInfo(`CSV generato: ${anchor.download} (${filteredAndSorted.length} righe, ${columns.length} colonne)`);
  }, [project, visibleColumns, filteredAndSorted, filteredTotals, codProg]);

  const wbsDetailNode = useMemo<TreeNode | null>(() => {
    if (!selectedRow) return null;
    const code = asText(selectedRow.codNodo);
    const description = asText(selectedRow.descr);
    const details: DetailField[] = WBS_COLUMNS.map((column) => ({
      label: column.label,
      value: formatCell(selectedRow[column.key], column) || "—",
      mono: column.kind !== "text" && column.kind !== "code",
    }));

    return {
      id: `wbs:${codProg}:${code}`,
      label: [code, description].filter(Boolean).join(" - ") || "Nodo WBS",
      sublabel: `${codProg} · ${formatMoney(toNumber(selectedRow.costoeffettivo) ?? 0)} costo effettivo`,
      details,
      raw: selectedRow,
    };
  }, [selectedRow, codProg]);

  const totalWidth = visibleColumns.reduce((sum, column) => sum + (widths[column.key] ?? column.width), 0);
  const projectTitle = asText(project?.descrprog);
  const projectClient = asText(project?.ragsocCg16);

  return (
    <main className="min-h-screen bg-slate-100 p-2 md:p-4">
      <div className="mx-auto flex h-[calc(100vh-1rem)] max-w-[1700px] flex-col overflow-hidden rounded-2xl border border-slate-300 bg-slate-50 shadow-[0_20px_60px_rgba(15,23,42,0.16)] md:h-[calc(100vh-2rem)]">
        <header className="border-b border-slate-200 bg-white px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              ← Explorer
            </Link>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-base font-semibold text-slate-900">
                WBS progetto <span className="font-mono">{codProg || "—"}</span>
                {projectTitle ? <span className="font-normal text-slate-600"> — {projectTitle}</span> : null}
              </h1>
              <p className="truncate text-xs text-slate-500">
                {project ? [projectClient, project?.codCliCg44 !== undefined ? `Cliente ${asText(project.codCliCg44)}` : ""].filter(Boolean).join(" · ") : "Caricamento..."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Filtra righe WBS..."
                className="w-56 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none placeholder:text-slate-400 focus:border-slate-400"
              />
              <button
                type="button"
                onClick={() => setShowColumns((value) => !value)}
                className={cx(
                  "rounded-lg border px-2.5 py-1.5 text-xs font-semibold",
                  showColumns
                    ? "border-slate-800 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                )}
              >
                Colonne
              </button>
              <Link
                href={`/wbs/ore?codProg=${encodeURIComponent(codProg)}`}
                className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100"
              >
                Carica ore
              </Link>
              <button
                type="button"
                onClick={exportCsv}
                disabled={!project}
                className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Esporta Excel/CSV
              </button>
            </div>
          </div>

          {project && (
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-slate-500">
              <span>
                Nodi WBS <span className="font-mono font-semibold text-slate-900">{nodes.length}</span>
              </span>
              <span>
                Costo prev. calc.{" "}
                <span className="font-mono font-semibold text-slate-900">{formatMoney(projectTotals.costoprevcalc ?? 0)}</span>
              </span>
              <span>
                Costo effettivo{" "}
                <span className="font-mono font-semibold text-slate-900">{formatMoney(projectTotals.costoeffettivo ?? 0)}</span>
              </span>
              <span>
                Costo ordinato{" "}
                <span className="font-mono font-semibold text-slate-900">{formatMoney(projectTotals.costoordinato ?? 0)}</span>
              </span>
              <span>
                Importo <span className="font-mono font-semibold text-slate-900">{formatMoney(projectTotals.importo ?? 0)}</span>
              </span>
              <span>
                Valore <span className="font-mono font-semibold text-slate-900">{formatMoney(projectTotals.importoval ?? 0)}</span>
              </span>
              <span>
                Ore uomo{" "}
                <span className="font-mono font-semibold text-slate-900">{formatNumber(projectTotals.__oreUomo ?? 0)} h</span>
              </span>
              <span>
                Costo ore{" "}
                <span className="font-mono font-semibold text-slate-900">{formatMoney(projectTotals.__costoOre ?? 0)}</span>
              </span>
            </div>
          )}
        </header>

        {showColumns && (
          <div className="border-b border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-start gap-5">
              {COLUMN_GROUPS.map((group) => (
                <div key={group} className="min-w-[170px]">
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-400">{group}</div>
                  <div className="flex flex-col gap-1">
                    {WBS_COLUMNS.filter((column) => column.group === group).map((column) => (
                      <label key={column.key} className="flex items-center gap-2 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={visibleKeys.has(column.key)}
                          disabled={column.key === "codNodo"}
                          onChange={() => toggleColumn(column.key)}
                        />
                        {column.label}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={resetColumns}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Ripristina predefinite
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-500">Caricamento WBS...</div>
        ) : error ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <div className="text-sm font-semibold text-rose-700">{error}</div>
            <Link
              href="/"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Torna all&apos;Explorer
            </Link>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_370px]">
            <div className="flex min-h-0 flex-col">
              <div className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-1.5 text-[11px] text-slate-500">
                <span>
                  {filteredAndSorted.length} di {nodes.length} nodi
                </span>
                {query.trim() && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    Azzera filtro
                  </button>
                )}
                {exportInfo && <span className="font-semibold text-emerald-700">{exportInfo}</span>}
                <span className="ml-auto hidden sm:inline">Clicca un&apos;intestazione per ordinare · trascina il bordo della colonna per ridimensionare</span>
              </div>
              <div className="min-h-0 flex-1 overflow-auto">
                <table
                  className="border-separate border-spacing-0 text-[13px]"
                  style={{ width: Math.max(totalWidth, 600) }}
                >
                  <colgroup>
                    {visibleColumns.map((column) => (
                      <col key={column.key} style={{ width: widths[column.key] ?? column.width }} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr>
                      {visibleColumns.map((column) => {
                        const sticky = column.key === "codNodo";
                        const sorted = sort?.key === column.key;
                        return (
                          <th
                            key={column.key}
                            style={{ width: widths[column.key] ?? column.width }}
                            className={cx(
                              "sticky top-0 border-b border-r border-slate-200 bg-slate-100 px-2 py-1.5 text-left align-bottom text-[10px] font-semibold uppercase tracking-wide text-slate-600",
                              sticky ? "left-0 z-30 shadow-[1px_0_0_0_rgb(226,232,240)]" : "z-20",
                              column.align === "right" ? "text-right" : "text-left"
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => toggleSort(column.key)}
                              title={`Ordina per ${column.label}`}
                              className={cx(
                                "flex w-full items-center gap-1",
                                column.align === "right" ? "justify-end" : "justify-start"
                              )}
                            >
                              <span className="truncate">{column.label}</span>
                              {sorted && <span className="text-slate-900">{sort?.dir === "asc" ? "▲" : "▼"}</span>}
                            </button>
                            {!sticky && (
                              <span
                                role="separator"
                                aria-orientation="vertical"
                                onMouseDown={(event) => startResize(event, column)}
                                onClick={(event) => event.stopPropagation()}
                                className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-slate-300"
                              />
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAndSorted.length === 0 ? (
                      <tr>
                        <td
                          colSpan={Math.max(1, visibleColumns.length)}
                          className="border-b border-slate-200 px-4 py-10 text-center text-sm text-slate-500"
                        >
                          {nodes.length === 0
                            ? "Nessun nodo WBS disponibile per questo progetto."
                            : "Nessun nodo corrisponde al filtro."}
                        </td>
                      </tr>
                    ) : (
                      filteredAndSorted.map((row, index) => {
                        const selected = selectedRow === row;
                        return (
                          <tr
                            key={index}
                            onClick={() => setSelectedRow(row)}
                            tabIndex={0}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                setSelectedRow(row);
                              }
                            }}
                            className={cx(
                              "group cursor-pointer outline-none",
                              selected ? "bg-amber-50" : "bg-white hover:bg-amber-50 focus:bg-amber-50"
                            )}
                          >
                            {visibleColumns.map((column) => {
                              const sticky = column.key === "codNodo";
                              const text = formatCell(row[column.key], column);
                              return (
                                <td
                                  key={column.key}
                                  className={cx(
                                    "border-b border-r border-slate-200 px-2 py-1 align-middle",
                                    column.align === "right" ? "text-right tabular-nums" : "text-left",
                                    sticky
                                      ? cx(
                                          "sticky left-0 z-10 font-mono shadow-[1px_0_0_0_rgb(226,232,240)]",
                                          selected ? "bg-amber-50" : "bg-white group-hover:bg-amber-50 group-focus:bg-amber-50"
                                        )
                                      : ""
                                  )}
                                >
                                  <span className="block max-w-[100%] truncate" title={text}>
                                    {text || <span className="text-slate-300">—</span>}
                                  </span>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  <tfoot>
                    <tr>
                      {visibleColumns.map((column) => {
                        const sticky = column.key === "codNodo";
                        let value = "";
                        if (column.key === "codNodo") value = `TOTALE (${filteredAndSorted.length})`;
                        else if (column.total) value = formatMoney(filteredTotals[column.key] ?? 0);
                        return (
                          <td
                            key={column.key}
                            className={cx(
                              "sticky bottom-0 border-t border-r border-slate-200 bg-slate-100 px-2 py-1.5 text-xs font-semibold text-slate-700",
                              sticky ? "left-0 z-30 shadow-[1px_0_0_0_rgb(226,232,240)]" : "z-20",
                              column.align === "right" ? "text-right tabular-nums" : "text-left"
                            )}
                          >
                            <span className="block truncate">{value}</span>
                          </td>
                        );
                      })}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <div className="hidden min-h-0 xl:block">
              <DetailPanel
                node={wbsDetailNode}
                title="Dettaglio nodo WBS"
                subtitle="Clicca una riga della griglia"
                emptyTitle="Seleziona un nodo WBS"
                emptyDescription="Clicca una riga per vedere tutti i campi del nodo."
                className="h-full"
              />
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
