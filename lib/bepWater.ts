import mssql from "mssql";

/**
 * Accesso al database gestionale Alyante (BEPWATER) per la lettura dei versamenti ore
 * e l'inserimento di nuovi versamenti tramite le stored procedure di Alyante.
 * Le credenziali arrivano da variabili ambiente (GESTIONALE_DB_*), mai dal codice.
 */

export const BEP_DITTA = 1;
export const ORE_COSTO_ORARIO_DEFAULT = 10;
export const ORE_CAUSALE_DEFAULT = "COST";
export const ORE_PDC_DEFAULT = 80;
export const ORE_CONTO_ORIGINE_DEFAULT = "7200050000";
export const ORE_CONTO_DESTINAZIONE_DEFAULT = "7200300000";
export const ORE_TIPO_VERSAMENTO_DEFAULT = 2;

let pool: mssql.ConnectionPool | null = null;
let poolPromise: Promise<mssql.ConnectionPool> | null = null;

function buildConfig(): mssql.config {
  const server = process.env.GESTIONALE_DB_SERVER?.trim();
  const database = process.env.GESTIONALE_DB_NAME?.trim();
  const user = process.env.GESTIONALE_DB_USER?.trim();
  const password = process.env.GESTIONALE_DB_PASSWORD;
  if (!server || !database || !user || !password) {
    throw new Error(
      "Connessione al DB gestionale non configurata (GESTIONALE_DB_SERVER / GESTIONALE_DB_NAME / GESTIONALE_DB_USER / GESTIONALE_DB_PASSWORD)"
    );
  }
  const parsedPort = Number(process.env.GESTIONALE_DB_PORT ?? "1433");
  return {
    server,
    port: Number.isFinite(parsedPort) ? parsedPort : 1433,
    database,
    user,
    password,
    requestTimeout: 120000,
    connectionTimeout: 20000,
    // useUTC: false — le date del gestionale (PD44_DATAREG) sono date locali "pure":
    // senza questa opzione node-mssql/tedious le converte in UTC (21/12 00:00 → 20/12 23:00),
    // e la "Interrogazione versamento tempi" per il 21/12 non trovava i versamenti.
    options: { encrypt: false, trustServerCertificate: true, useUTC: false },
    pool: { max: 4, idleTimeoutMillis: 10000 },
  };
}

export async function getBepPool(): Promise<mssql.ConnectionPool> {
  if (pool) return pool;
  if (poolPromise) return poolPromise;

  poolPromise = (async () => {
    const nextPool = new mssql.ConnectionPool(buildConfig());
    const connected = await nextPool.connect();
    pool = connected;
    return connected;
  })().catch((error) => {
    pool = null;
    poolPromise = null;
    throw error;
  });

  return poolPromise;
}

function asNumber(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function asText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

export interface BepEmployee {
  codDip: string;
  cognome: string;
  nome: string;
  nomeCompleto: string;
  qualifica: string;
  codQual: string;
  valenza: number;
}

export interface BepCodeLabel {
  cod: string;
  descr: string;
}

export interface BepVersamento {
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

export interface CreateVersamentoInput {
  codProg: string;
  codNodo: string;
  codAttivita: string;
  codDipendente: string;
  data: string;
  ore: number;
  costoOrario?: number;
  note?: string;
  commessa?: string;
}

export interface CreateVersamentoResult {
  id: number;
  oreOrd: number;
  minOrd: number;
  secOrd: number;
  costoOrario: number;
  importo: number;
  causale: string;
  contoOrigine: string;
  contoDestinazione: string;
}

const VALIDATION_ERRORS: Record<number, string> = {
  10000: "Manca il codice ditta",
  10100: "Manca il codice progetto",
  10110: "Manca il codice nodo WBS",
  10120: "Manca il codice attività (di progetto o generica)",
  10130: "Mancano i codici dipendente e/o attrezzatura",
  10140: "Data di registrazione non valida",
  10150: "Il codice progetto supera i 25 caratteri",
  10160: "Il codice nodo supera i 25 caratteri",
  10170: "Il codice attività supera i 25 caratteri",
  10172: "Il codice attività generica supera i 25 caratteri",
  10180: "Il codice dipendente supera i 5 caratteri",
  10190: "Il codice attrezzatura supera i 20 caratteri",
  10200: "Il codice progetto indicato non esiste",
  10210: "Il codice nodo indicato non esiste per questo progetto",
  10220: "Il codice attività indicato non esiste",
  10222: "Il codice attività generica indicato non esiste",
  10410: "Il codice dipendente indicato non esiste",
  10420: "Il codice attrezzatura indicato non esiste",
};

export class BepValidationError extends Error {
  code: number;
  constructor(code: number, message: string) {
    super(message);
    this.name = "BepValidationError";
    this.code = code;
  }
}

export async function listEmployees(): Promise<BepEmployee[]> {
  const connection = await getBepPool();
  const request = connection.request();
  request.input("ditta", mssql.Decimal(5), BEP_DITTA);
  const result = await request.query(`
    SELECT
      ISNULL(RTRIM(PD06_CODDIP), '') AS codDip,
      ISNULL(LTRIM(RTRIM(PD06_COGNOME)), '') AS cognome,
      ISNULL(LTRIM(RTRIM(PD06_NOME)), '') AS nome,
      ISNULL(RTRIM(PD06_CODQUAL_PD04), '') AS codQual,
      ISNULL(CAST(PD06_VALENZA AS INT), 0) AS valenza
    FROM dbo.PD06_DIPENDENTI
    WHERE PD06_DITTA_CG18 = @ditta
    ORDER BY PD06_CODDIP
  `);
  return (result.recordset as Record<string, unknown>[])
    .map((row) => {
      const codDip = asText(row.codDip);
      const cognome = asText(row.cognome);
      const nome = asText(row.nome);
      return {
        codDip,
        cognome,
        nome,
        nomeCompleto: [cognome, nome].filter(Boolean).join(" ") || "(senza nome)",
        qualifica: asText(row.codQual),
        codQual: asText(row.codQual),
        valenza: asNumber(row.valenza),
      };
    })
    .filter((employee) => employee.nomeCompleto !== "(senza nome)");
}

export async function listProjectActivities(codProg: string): Promise<BepCodeLabel[]> {
  const connection = await getBepPool();
  const request = connection.request();
  request.input("ditta", mssql.Decimal(5), BEP_DITTA);
  request.input("codProg", mssql.NVarChar(50), codProg);
  const result = await request.query(`
    SELECT ISNULL(RTRIM(PD0D_CODATTIVITA), '') AS cod, ISNULL(LTRIM(RTRIM(PD0D_DESCR)), '') AS descr
    FROM dbo.PD0D_ATTIVITA
    WHERE PD0D_DITTA_CG18 = @ditta AND RTRIM(PD0D_CODPROG_PD68) = @codProg
    ORDER BY PD0D_CODATTIVITA
  `);
  return (result.recordset as Record<string, unknown>[])
    .map((row) => ({ cod: asText(row.cod), descr: asText(row.descr) }))
    .filter((item) => item.cod.length > 0);
}

export async function listGenericActivities(): Promise<BepCodeLabel[]> {
  const connection = await getBepPool();
  const result = await connection.request().query(`
    SELECT ISNULL(RTRIM(PD66_CODICEATT), '') AS cod, ISNULL(LTRIM(RTRIM(PD66_DESCR)), '') AS descr
    FROM dbo.PD66_ATTIVITAGEN
    WHERE PD66_DITTA_CG18 = 1
    ORDER BY PD66_CODICEATT
  `);
  return (result.recordset as Record<string, unknown>[])
    .map((row) => ({ cod: asText(row.cod), descr: asText(row.descr) }))
    .filter((item) => item.cod.length > 0);
}

export async function listWbsNodes(codProg: string): Promise<BepCodeLabel[]> {
  const connection = await getBepPool();
  const request = connection.request();
  request.input("ditta", mssql.Decimal(5), BEP_DITTA);
  request.input("codProg", mssql.NVarChar(50), codProg);
  const result = await request.query(`
    SELECT ISNULL(RTRIM(PD0C_CODNODO), '') AS cod, ISNULL(LTRIM(RTRIM(PD0C_DESCR)), '') AS descr
    FROM dbo.PD0C_NODO
    WHERE PD0C_DITTA_CG18 = @ditta AND RTRIM(PD0C_CODPROG_PD68) = @codProg
    ORDER BY PD0C_CODNODO
  `);
  return (result.recordset as Record<string, unknown>[])
    .map((row) => ({ cod: asText(row.cod), descr: asText(row.descr) }))
    .filter((item) => item.cod.length > 0);
}

export interface BepWbsStructure {
  /** true se il progetto ha la struttura WBS in PD0G/PD0H (aggiornata dal gestionale) */
  linked: boolean;
  nodi: BepCodeLabel[];
  /** nodo WBS -> attività collegate nel piano (PD0H_INDTIPORIGA = 1) */
  attivitaPerNodo: Record<string, BepCodeLabel[]>;
}

/**
 * Struttura WBS del progetto come la conosce il gestionale: i nodi sono quelli di
 * PD0G_DISBAPROG e le attività sono collegate ai nodi tramite PD0H_LEGDISBAPROG
 * (PD0H_INDTIPORIGA = 1). Il consuntivo WBS/Gantt di Alyante (SPPD_GANTTWBSDATA)
 * aggancia i versamenti con PD44_CODNODO_PD0C = nodo e PD44_CODATTIVITA_PD0D = attività
 * di questi legami: un versamento con una coppia nodo/attività non prevista non
 * compare nei consuntivi WBS.
 */
export async function listWbsStructure(codProg: string): Promise<BepWbsStructure> {
  const connection = await getBepPool();

  const nodesRequest = connection.request();
  nodesRequest.input("ditta", mssql.Decimal(5), BEP_DITTA);
  nodesRequest.input("codProg", mssql.NVarChar(50), codProg);
  const nodeRows = await nodesRequest.query(`
    SELECT DISTINCT
      ISNULL(RTRIM(g.PD0G_CODNODO_PD0C), '') AS cod,
      ISNULL(LTRIM(RTRIM(n.PD0C_DESCR)), '') AS descr
    FROM dbo.PD0G_DISBAPROG g
    LEFT JOIN dbo.PD0C_NODO n
      ON n.PD0C_DITTA_CG18 = g.PD0G_DITTA_CG18
     AND n.PD0C_CODPROG_PD68 = g.PD0G_CODPROG_PD68
     AND n.PD0C_CODNODO = g.PD0G_CODNODO_PD0C
    WHERE g.PD0G_DITTA_CG18 = @ditta AND RTRIM(g.PD0G_CODPROG_PD68) = @codProg
    ORDER BY 1
  `);
  const nodi = (nodeRows.recordset as Record<string, unknown>[])
    .map((row) => ({ cod: asText(row.cod), descr: asText(row.descr) }))
    .filter((item) => item.cod.length > 0);

  if (nodi.length === 0) {
    return { linked: false, nodi: await listWbsNodes(codProg), attivitaPerNodo: {} };
  }

  const activitiesRequest = connection.request();
  activitiesRequest.input("ditta", mssql.Decimal(5), BEP_DITTA);
  activitiesRequest.input("codProg", mssql.NVarChar(50), codProg);
  const activityRows = await activitiesRequest.query(`
    SELECT DISTINCT
      ISNULL(RTRIM(g.PD0G_CODNODO_PD0C), '') AS nodo,
      ISNULL(RTRIM(h.PD0H_CODATTIVITA_PD0D), '') AS cod,
      ISNULL(LTRIM(RTRIM(a.PD0D_DESCR)), '') AS descr
    FROM dbo.PD0H_LEGDISBAPROG h
    INNER JOIN dbo.PD0G_DISBAPROG g ON g.PD0G_IDDISBAPROG = h.PD0H_IDDISBAPROG_PD0G
    LEFT JOIN dbo.PD0D_ATTIVITA a
      ON a.PD0D_DITTA_CG18 = g.PD0G_DITTA_CG18
     AND a.PD0D_CODPROG_PD68 = g.PD0G_CODPROG_PD68
     AND a.PD0D_CODATTIVITA = h.PD0H_CODATTIVITA_PD0D
    WHERE g.PD0G_DITTA_CG18 = @ditta
      AND RTRIM(g.PD0G_CODPROG_PD68) = @codProg
      AND h.PD0H_INDTIPORIGA = 1
      AND h.PD0H_CODATTIVITA_PD0D IS NOT NULL
      AND RTRIM(h.PD0H_CODATTIVITA_PD0D) <> ''
    ORDER BY nodo, cod
  `);
  const attivitaPerNodo: Record<string, BepCodeLabel[]> = {};
  for (const raw of activityRows.recordset as Record<string, unknown>[]) {
    const nodo = asText(raw.nodo);
    const cod = asText(raw.cod);
    if (!nodo || !cod) continue;
    const list = attivitaPerNodo[nodo] ?? [];
    if (!list.some((item) => item.cod === cod)) list.push({ cod, descr: asText(raw.descr) });
    attivitaPerNodo[nodo] = list;
  }

  return { linked: true, nodi, attivitaPerNodo };
}

/**
 * Controlla che la coppia nodo/attività esista fra i legami WBS del progetto.
 * Ritorna true anche quando il progetto non ha struttura WBS (nessun PD0G) o
 * quando l'attività è un'attività generica (PD66_ATTIVITAGEN).
 */
export async function isWbsPairValid(codProg: string, codNodo: string, codAttivita: string): Promise<boolean> {
  const connection = await getBepPool();
  const request = connection.request();
  request.input("ditta", mssql.Decimal(5), BEP_DITTA);
  request.input("codProg", mssql.NVarChar(50), codProg);
  request.input("codNodo", mssql.NVarChar(50), codNodo);
  request.input("codAttivita", mssql.NVarChar(50), codAttivita);
  const result = await request.query(`
    SELECT
      (SELECT COUNT(*) FROM dbo.PD66_ATTIVITAGEN
        WHERE PD66_DITTA_CG18 = @ditta AND RTRIM(PD66_CODICEATT) = @codAttivita) AS generiche,
      (SELECT COUNT(*) FROM dbo.PD0G_DISBAPROG
        WHERE PD0G_DITTA_CG18 = @ditta AND RTRIM(PD0G_CODPROG_PD68) = @codProg) AS nodi_wbs,
      (SELECT COUNT(*)
        FROM dbo.PD0H_LEGDISBAPROG h
        INNER JOIN dbo.PD0G_DISBAPROG g ON g.PD0G_IDDISBAPROG = h.PD0H_IDDISBAPROG_PD0G
        WHERE g.PD0G_DITTA_CG18 = @ditta
          AND RTRIM(g.PD0G_CODPROG_PD68) = @codProg
          AND RTRIM(g.PD0G_CODNODO_PD0C) = @codNodo
          AND h.PD0H_INDTIPORIGA = 1
          AND RTRIM(h.PD0H_CODATTIVITA_PD0D) = @codAttivita) AS coppia
  `);
  const row = (result.recordset?.[0] ?? {}) as Record<string, unknown>;
  if (asNumber(row.generiche) > 0) return true;
  if (asNumber(row.nodi_wbs) === 0) return true;
  return asNumber(row.coppia) > 0;
}

export async function listVersamenti(codProg: string): Promise<BepVersamento[]> {
  const connection = await getBepPool();
  const request = connection.request();
  request.input("ditta", mssql.Decimal(5), BEP_DITTA);
  request.input("codProg", mssql.NVarChar(50), codProg);
  const result = await request.query(`
    SELECT
      v.PD44_PRGMVORE_PD31 AS id,
      v.PD44_DATAREG AS dataReg,
      ISNULL(RTRIM(v.PD44_CODDIP_PD06), '') AS codDip,
      ISNULL(LTRIM(RTRIM(ISNULL(e.PD06_COGNOME, '') + ' ' + ISNULL(e.PD06_NOME, ''))), '') AS dipendente,
      ISNULL(RTRIM(v.PD44_CODNODO_PD0C), '') AS codNodo,
      ISNULL(RTRIM(v.PD44_CODATTIVITA_PD0D), '') AS codAttivita,
      ISNULL(v.PD44_OREORD, 0) AS oreOrd,
      ISNULL(v.PD44_MINORD, 0) AS minOrd,
      ISNULL(v.PD44_SECORD, 0) AS secOrd,
      ISNULL(v.PD44_ORESTRAORD, 0) AS oreStraord,
      ISNULL(v.PD44_MINSTRAORD, 0) AS minStraord,
      ISNULL(v.PD44_SECSTRAORD, 0) AS secStraord,
      ISNULL(v.PD44_COSTODQR, 0) AS costoOrario,
      ISNULL(v.PD44_IMPDQR, 0) AS importo,
      ISNULL(RTRIM(v.PD44_VALUTADQR), '') AS valuta,
      ISNULL(RTRIM(v.PD44_CODICE_CI03), '') AS causale,
      ISNULL(RTRIM(v.PD44_CONTOORIG_PC03), '') AS contoOrigine,
      ISNULL(RTRIM(v.PD44_CONTODEST_PC03), '') AS contoDestinazione,
      ISNULL(v.PD44_INDTIPOVERS, 0) AS indTipoVers,
      ISNULL(RTRIM(v.PD44_CODCOMM), '') AS commessa,
      ISNULL(LTRIM(RTRIM(v.PD44_NOTE)), '') AS note
    FROM dbo.PD44_VERSORE v
    LEFT JOIN dbo.PD06_DIPENDENTI e
      ON e.PD06_DITTA_CG18 = v.PD44_DITTA_CG18 AND e.PD06_CODDIP = v.PD44_CODDIP_PD06
    WHERE v.PD44_DITTA_CG18 = @ditta AND RTRIM(v.PD44_CODPROG_PD14) = @codProg
    ORDER BY v.PD44_DATAREG DESC, v.PD44_PRGMVORE_PD31 DESC
  `);

  return (result.recordset as Record<string, unknown>[]).map((row) => {
    const oreOrd = asNumber(row.oreOrd);
    const minOrd = asNumber(row.minOrd);
    const secOrd = asNumber(row.secOrd);
    const oreStraord = asNumber(row.oreStraord);
    const minStraord = asNumber(row.minStraord);
    const secStraord = asNumber(row.secStraord);
    const oreTotali =
      oreOrd + minOrd / 60 + secOrd / 3600 + oreStraord + minStraord / 60 + secStraord / 3600;
    const dataReg = row.dataReg instanceof Date ? row.dataReg.toISOString() : asText(row.dataReg);
    return {
      id: asNumber(row.id),
      dataReg,
      codDip: asText(row.codDip),
      dipendente: asText(row.dipendente),
      codNodo: asText(row.codNodo),
      codAttivita: asText(row.codAttivita),
      oreOrd,
      minOrd,
      secOrd,
      oreStraord,
      minStraord,
      secStraord,
      oreTotali: Math.round(oreTotali * 100) / 100,
      costoOrario: asNumber(row.costoOrario),
      importo: asNumber(row.importo),
      valuta: asText(row.valuta),
      causale: asText(row.causale),
      contoOrigine: asText(row.contoOrigine),
      contoDestinazione: asText(row.contoDestinazione),
      indTipoVers: asNumber(row.indTipoVers),
      commessa: asText(row.commessa),
      note: asText(row.note),
    };
  });
}

export interface BepOreSummaryEntry {
  ore: number;
  importo: number;
}

export interface BepOreSummary {
  byProg: Record<string, BepOreSummaryEntry>;
  byNode: Record<string, BepOreSummaryEntry>;
}

/** Ore e importo complessivi per progetto e per progetto+nodo (chiave `${codProg}||${codNodo}`). */
export async function getOreSummary(): Promise<BepOreSummary> {
  const connection = await getBepPool();
  const request = connection.request();
  request.input("ditta", mssql.Decimal(5), BEP_DITTA);
  const result = await request.query(`
    SELECT
      ISNULL(RTRIM(PD44_CODPROG_PD14), '') AS codProg,
      ISNULL(RTRIM(PD44_CODNODO_PD0C), '') AS codNodo,
      SUM(ISNULL(PD44_OREORD,0) + ISNULL(PD44_MINORD,0)/60.0 + ISNULL(PD44_SECORD,0)/3600.0
        + ISNULL(PD44_ORESTRAORD,0) + ISNULL(PD44_MINSTRAORD,0)/60.0 + ISNULL(PD44_SECSTRAORD,0)/3600.0) AS ore,
      SUM(ISNULL(PD44_IMPDQR,0)) AS importo
    FROM dbo.PD44_VERSORE
    WHERE PD44_DITTA_CG18 = @ditta
    GROUP BY RTRIM(PD44_CODPROG_PD14), RTRIM(PD44_CODNODO_PD0C)
  `);
  const byProg: Record<string, BepOreSummaryEntry> = {};
  const byNode: Record<string, BepOreSummaryEntry> = {};
  for (const raw of result.recordset as Record<string, unknown>[]) {
    const codProg = asText(raw.codProg);
    const codNodo = asText(raw.codNodo);
    const ore = asNumber(raw.ore);
    const importo = asNumber(raw.importo);
    if (!codProg) continue;
    const prog = byProg[codProg] ?? { ore: 0, importo: 0 };
    prog.ore = Math.round((prog.ore + ore) * 100) / 100;
    prog.importo = Math.round((prog.importo + importo) * 100) / 100;
    byProg[codProg] = prog;
    byNode[`${codProg}||${codNodo}`] = {
      ore: Math.round(ore * 100) / 100,
      importo: Math.round(importo * 100) / 100,
    };
  }
  return { byProg, byNode };
}

function requireText(value: unknown, message: string): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new BepValidationError(0, message);
  return text;
}

export async function createVersamento(input: CreateVersamentoInput): Promise<CreateVersamentoResult> {
  const codProg = requireText(input.codProg, "Progetto mancante");
  const codNodo = requireText(input.codNodo, "Nodo WBS mancante");
  const codAttivita = requireText(input.codAttivita, "Attività mancante");
  const codDipendente = requireText(input.codDipendente, "Dipendente mancante");

  if (codProg.length > 25) throw new BepValidationError(10150, VALIDATION_ERRORS[10150]);
  if (codNodo.length > 25) throw new BepValidationError(10160, VALIDATION_ERRORS[10160]);
  if (codAttivita.length > 25) throw new BepValidationError(10170, VALIDATION_ERRORS[10170]);
  if (codDipendente.length > 5) throw new BepValidationError(10180, VALIDATION_ERRORS[10180]);

  const ore = Number(input.ore);
  if (!Number.isFinite(ore) || ore <= 0) throw new BepValidationError(0, "Le ore devono essere un numero maggiore di zero");
  const totalMinutes = Math.round(ore * 60);
  const oreInt = Math.floor(totalMinutes / 60);
  const minInt = totalMinutes % 60;
  const secInt = 0;

  const parsedCost = Number(input.costoOrario);
  const costoOrario = Number.isFinite(parsedCost) && parsedCost >= 0 ? parsedCost : ORE_COSTO_ORARIO_DEFAULT;
  const importo = Math.round(ore * costoOrario * 1000000) / 1000000;

  const data = new Date(`${input.data.trim()}T00:00:00`);
  if (Number.isNaN(data.getTime())) throw new BepValidationError(10140, VALIDATION_ERRORS[10140]);

  const note = typeof input.note === "string" ? input.note.trim() : "";
  const commessa = typeof input.commessa === "string" ? input.commessa.trim() : "";

  if (!(await isWbsPairValid(codProg, codNodo, codAttivita))) {
    throw new BepValidationError(
      0,
      `L'attività "${codAttivita}" non è collegata al nodo WBS "${codNodo}" nel piano del progetto: il gestionale non la mostrerebbe nei consuntivi WBS. Scegliere una delle attività previste per il nodo.`
    );
  }

  const connection = await getBepPool();
  const transaction = new mssql.Transaction(connection);
  await transaction.begin(mssql.ISOLATION_LEVEL.READ_COMMITTED);

  try {
    // 1) Validazione con la stored procedure Alyante
    const validationRequest = transaction.request();
    validationRequest.input("TypeOPER", mssql.TinyInt, 0);
    validationRequest.input("Ditta", mssql.Decimal(5), BEP_DITTA);
    validationRequest.input("DtReg", mssql.DateTime, data);
    validationRequest.input("CodProgetto", mssql.Char(50), codProg);
    validationRequest.input("CodNodo", mssql.Char(50), codNodo);
    validationRequest.input("CodAttivita", mssql.Char(50), codAttivita);
    validationRequest.input("CodAttGenerica", mssql.Char(50), "");
    validationRequest.input("Dipendente", mssql.Char(50), codDipendente);
    validationRequest.input("Attrezzatura", mssql.Char(50), "");
    validationRequest.input("Ore1", mssql.Decimal(18, 2), ore);
    validationRequest.input("Ore2", mssql.Decimal(18, 2), 0);
    validationRequest.input("Ore3", mssql.Decimal(18, 2), 0);
    validationRequest.input("Ore4", mssql.Decimal(18, 2), 0);
    validationRequest.input("DtStart", mssql.DateTime, null);
    validationRequest.input("DtEnd", mssql.DateTime, null);
    const validation = await validationRequest.execute("dbo.SPVC_TEST_VERSAMENTI");
    const validationCode = Number(validation.returnValue ?? 0);
    if (validationCode !== 0) {
      throw new BepValidationError(
        validationCode,
        VALIDATION_ERRORS[validationCode] ?? `Validazione Alyante non superata (codice ${validationCode})`
      );
    }

    // 2) Inserimento con la stored procedure Alyante (PD44_VERSORE + VC6A_LNKTAB)
    const insertRequest = transaction.request();
    insertRequest.input("Ditta", mssql.Decimal(5), BEP_DITTA);
    insertRequest.input("DtReg", mssql.DateTime, data);
    insertRequest.input("Valuta", mssql.Char(4), "EURO");
    insertRequest.input("CodProgetto", mssql.Char(25), codProg);
    insertRequest.input("CodNodo", mssql.Char(25), codNodo);
    insertRequest.input("CodAttivita", mssql.Char(25), codAttivita);
    insertRequest.input("Dipendente", mssql.Char(5), codDipendente);
    insertRequest.input("IdAtz", mssql.Int, null);
    insertRequest.input("LstAtz", mssql.VarChar(10), null);
    insertRequest.input("Ore", mssql.Decimal(3, 0), oreInt);
    insertRequest.input("Minuti", mssql.Decimal(3, 0), minInt);
    insertRequest.input("Secondi", mssql.Decimal(3, 0), secInt);
    insertRequest.input("UmTempoDQR", mssql.Decimal(2, 0), 2);
    insertRequest.input("INDCOSDQR", mssql.Decimal(2, 0), 0);
    insertRequest.input("COSTODQR", mssql.Decimal(17, 6), costoOrario);
    insertRequest.input("IMPDQR", mssql.Decimal(17, 6), importo);
    insertRequest.input("CAUSALE", mssql.Char(4), ORE_CAUSALE_DEFAULT);
    insertRequest.input("PDC_PC01", mssql.Decimal(3, 0), ORE_PDC_DEFAULT);
    insertRequest.input("CTORIG_PC03", mssql.Char(15), ORE_CONTO_ORIGINE_DEFAULT);
    insertRequest.input("CTODEST_PC03", mssql.Char(15), ORE_CONTO_DESTINAZIONE_DEFAULT);
    insertRequest.input("PDCVDS_PC01", mssql.Decimal(3, 0), ORE_PDC_DEFAULT);
    insertRequest.input("VDSORIG_PC03", mssql.Char(15), ORE_CONTO_ORIGINE_DEFAULT);
    insertRequest.input("VDSDEST_PC03", mssql.Char(15), ORE_CONTO_DESTINAZIONE_DEFAULT);
    insertRequest.input("INDTIPOVERS", mssql.Decimal(2, 0), ORE_TIPO_VERSAMENTO_DEFAULT);
    await insertRequest.execute("dbo.SPVC_UPD_VERSAMENTI");

    // 3) Recupero id inserito (la SP non lo restituisce)
    const idRequest = transaction.request();
    idRequest.input("ditta", mssql.Decimal(5), BEP_DITTA);
    idRequest.input("codProg", mssql.NVarChar(50), codProg);
    idRequest.input("codNodo", mssql.NVarChar(50), codNodo);
    idRequest.input("codAttivita", mssql.NVarChar(50), codAttivita);
    idRequest.input("codDip", mssql.NVarChar(5), codDipendente);
    const idResult = await idRequest.query(`
      SELECT TOP 1 PD44_PRGMVORE_PD31 AS id
      FROM dbo.PD44_VERSORE
      WHERE PD44_DITTA_CG18 = @ditta
        AND RTRIM(PD44_CODPROG_PD14) = @codProg
        AND RTRIM(PD44_CODNODO_PD0C) = @codNodo
        AND RTRIM(PD44_CODATTIVITA_PD0D) = @codAttivita
        AND RTRIM(PD44_CODDIP_PD06) = @codDip
      ORDER BY PD44_PRGMVORE_PD31 DESC
    `);
    const id = asNumber((idResult.recordset?.[0] as Record<string, unknown> | undefined)?.id);
    if (!id) throw new Error("Versamento inserito ma id non trovato");

    if (note || commessa) {
      const updateRequest = transaction.request();
      updateRequest.input("id", mssql.Decimal(12, 0), id);
      updateRequest.input("ditta", mssql.Decimal(5), BEP_DITTA);
      updateRequest.input("note", mssql.NVarChar(255), note || null);
      updateRequest.input("commessa", mssql.Char(25), commessa || null);
      await updateRequest.query(`
        UPDATE dbo.PD44_VERSORE
        SET PD44_NOTE = @note, PD44_CODCOMM = @commessa
        WHERE PD44_PRGMVORE_PD31 = @id AND PD44_DITTA_CG18 = @ditta
      `);
    }

    await transaction.commit();

    return {
      id,
      oreOrd: oreInt,
      minOrd: minInt,
      secOrd: secInt,
      costoOrario,
      importo,
      causale: ORE_CAUSALE_DEFAULT,
      contoOrigine: ORE_CONTO_ORIGINE_DEFAULT,
      contoDestinazione: ORE_CONTO_DESTINAZIONE_DEFAULT,
    };
  } catch (error) {
    await transaction.rollback().catch(() => undefined);
    throw error;
  }
}
