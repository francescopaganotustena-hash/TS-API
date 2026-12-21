# TS-API - Stato attuale (handover)

- **Ultima revisione documentale:** 2026-12-21
- **Ultimo commit codice:** `df16416` — "Fix document loading stability after service restart" (2026-03-30, branch `main`)
- **Repository:** `https://github.com/francescopaganotustena-hash/TS-API`

Questo è l'**unico documento di stato corrente**. La guida operativa è [README.md](README.md); la cronologia è in [docs/PROJECT_HISTORY_COMPLETE.md](docs/PROJECT_HISTORY_COMPLETE.md) e [docs/activity-log.md](docs/activity-log.md); i documenti superati sono in [docs/archive/](docs/archive/).

## 1) Obiettivo

Portale locale (Next.js 15 App Router + TypeScript + Tailwind CSS + React 19) su `http://localhost:3000` per esplorare dati Alyante/gestionale — clienti, fornitori, articoli, ordini, righe ordine, progetti — con cache locale su SQL Server e sincronizzazione controllata.

## 2) Architettura del codice

- **Frontend:** [app/page.tsx](app/page.tsx) (Explorer ad albero), [app/sync/page.tsx](app/sync/page.tsx) (pagina Sync), [components/explorer/](components/explorer/) (`TreeExplorer`, `ResourceSidebar`, `DetailPanel`, `SyncPanel`), [components/DataTable.tsx](components/DataTable.tsx), [components/SearchForm.tsx](components/SearchForm.tsx).
- **Vista WBS Excel-like:** [app/wbs/page.tsx](app/wbs/page.tsx) — pagina dedicata per singolo progetto (`/wbs?codProg=<codice>`), raggiunta dall'Explorer (link in testata e nel dettaglio quando è selezionato un progetto o un nodo WBS del ramo `progetti`). Griglia con tutte le colonne WBS (pannello Colonne mostra/nascondi, `codNodo` sempre visibile e bloccato a sinistra), intestazioni e totale sticky, colonne ridimensionabili, ordinamento per intestazione, filtro rapido, riga TOTALE, strip totali progetto, export Excel/CSV (`;`, decimali con virgola, BOM UTF-8, colonne visibili + righe filtrate/ordinate + totale), drilldown click riga → `DetailPanel` con tutti i campi e Raw JSON. Il filtro esatto lato SQL `codProgExact` su `/api/local/progetti` (implementato in [app/api/_syncStoreSqlServer.ts](app/api/_syncStoreSqlServer.ts)) alimenta la pagina.
- **Simulatori documento:** [app/fattura-simulata](app/fattura-simulata/page.tsx), [app/ordine-simulato](app/ordine-simulato/page.tsx), [app/ddt-simulato](app/ddt-simulato/page.tsx).
- **API route handlers:** [app/api/local/[resource]/route.ts](app/api/local/[resource]/route.ts), [app/api/local/meta/route.ts](app/api/local/meta/route.ts), [app/api/sync/start/route.ts](app/api/sync/start/route.ts), [app/api/sync/status/[jobId]/route.ts](app/api/sync/status/[jobId]/route.ts), [app/api/sync/cancel/route.ts](app/api/sync/cancel/route.ts), [app/api/sync/history/route.ts](app/api/sync/history/route.ts), [app/api/dati/route.ts](app/api/dati/route.ts).
- **Sync engine:** [app/api/_syncEngine.ts](app/api/_syncEngine.ts) (fetch dal gestionale, normalizzazione, full/incremental, scope).
- **Store:** [app/api/_syncStore.ts](app/api/_syncStore.ts) (facade) e [app/api/_syncStoreSqlServer.ts](app/api/_syncStoreSqlServer.ts) (unica implementazione: SQL Server via driver `mssql`; nessun ORM, nessun provider JSON).
- **Tipi:** [app/api/_syncTypes.ts](app/api/_syncTypes.ts).
- **Versamento ore / BEPWATER:** [lib/bepWater.ts](lib/bepWater.ts) (connessione SQL `GESTIONALE_DB_*` al DB gestionale `BEPWATER`, letture dipendenti/nodi/attività/versamenti e `createVersamento` con `SPVC_TEST_VERSAMENTI` + `SPVC_UPD_VERSAMENTI` in transazione), [app/api/wbs/ore/route.ts](app/api/wbs/ore/route.ts) (`GET`/`POST`), [app/wbs/ore/page.tsx](app/wbs/ore/page.tsx) (maschera per progetto/commessa → dipendente), colonne "Ore uomo"/"Costo ore" e pulsante "Carica ore" in [app/wbs/page.tsx](app/wbs/page.tsx).
- **Client gestionale:** [lib/api.ts](lib/api.ts); **albero:** [lib/explorerTree.ts](lib/explorerTree.ts).
- **Schema DB:** [sql/sqlserver/001_init.sql](sql/sqlserver/001_init.sql).

## 3) Dati e risorse

Mappatura risorse → entità gestionale (in [lib/api.ts](lib/api.ts)):

| Risorsa locale | Entità Alyante |
|---|---|
| `clienti` | `cliente` |
| `fornitori` | `fornitore` |
| `articoli` | `Articolo` |
| `ordini` | `Documento` |
| `righeOrdine` | `RigaDocumento` |
| `progetti` | `Progetto` |

Tabelle SQL (schema `dbo`): `sync_jobs`, `sync_meta`, `sync_resource_meta`, `cache_clienti`, `cache_fornitori`, `cache_articoli`, `cache_ordini`, `cache_righe_ordine`, `cache_progetti`.

## 4) Regole e comportamenti confermati nel codice (verifica 2026-12-21)

### Ricerca e paginazione gestionale

- `pageNumber` **zero-based**; `pageSize` minima lato UI **100** (`MIN_PAGE_SIZE = 100` in [lib/api.ts](lib/api.ts)) con raccolta interna a batch da **50** (`REMOTE_SAFE_PAGE_SIZE = 50`).
- Ricerca estesa con fallback locale su errori `400`/`500` o lista vuota anomala; normalizzazione descrizioni articoli e nomi clienti/fornitori.
- `totalCount` remoto non affidabile in alcune risposte: non usarlo come fonte unica.

### Sync

- Modalità: `full` di default; `incremental` solo se `SYNC_INCREMENTAL_ENABLED` è attivo (altrimenti fallback a full con warning). Scope `full` o `resource`; trigger `manual` o `read-through`.
- Flag (default `false` se non impostati): `SYNC_INCREMENTAL_ENABLED`, `SYNC_ON_DEMAND_ENABLED`.
- Limiti ([app/api/sync/start/route.ts](app/api/sync/start/route.ts)): `pageSize` default **100** (min 25, max 1000); `maxPages` default **1000** (max 5000); `overlapHours` default **24** (1..168).
- Un solo job attivo alla volta (HTTP 409); i job rimasti `running`/`queued` oltre **10 minuti** vengono marcati interrotti all'avvio successivo.
- **On-demand** (solo con `SYNC_ON_DEMAND_ENABLED=true`): le `GET /api/local/[resource]` possono avviare/attendere una sync della risorsa quando la cache è stale. TTL per risorsa: `clienti`/`fornitori` 24h, `articoli` 6h, `ordini`/`righeOrdine` 15min. Tuning: `SYNC_ON_DEMAND_ATTACH_WAIT_MS=3000`, `SYNC_ON_DEMAND_PAGE_SIZE=100`, `SYNC_ON_DEMAND_MAX_PAGES=1000`, `SYNC_ON_DEMAND_LOCK_TTL_MS=30000`.
- **Progetti** (aggiunta il 2026-12-21): l'API `Progetto` non espone un campo data (`ProgettoPDDTO`: `codProg`, `descrprog`, `codCliCg44`, `ragsocCg16`, `dittaCg18`, `tipoprog`, `tipoPd`, `codCausalePd61`, `codDestinMg22`, `codiceivaCg28`, `nodi`), quindi l'incrementale richiesto per `progetti` ripiega automaticamente su una sync completa con messaggio nel job. TTL on-demand: 24h. Filtri locali supportati: `codProg`/`descrprog` (LIKE), `codCliCg44`/`ditta` (uguaglianza), `ragsocCg16` (LIKE), `tipoprog`/`tipoPd` (LIKE).
- **WBS progetti**: la `_op=search` di `Progetto` restituisce `nodi: []`; i nodi (`NodoPDDTO`: `codNodo`, `descr`, date previste/pianificate/effettive, `costoprevman`, `costoprevcalc`, `costoeffettivo`, `costoordinato`, `importo`, `importoval`, `impprevcalc`, `percmargine`, `duratagg`, `valutaCg08`, `alivaCg28`, flag…) si leggono dal dettaglio `GET /Progetto/{codProg}`. `enrichRows` in [lib/api.ts](lib/api.ts) esegue questo arricchimento con concorrenza limitata a 8 richieste (vale per sync manuale, on-demand e `/api/dati`). I nodi sono salvati integralmente nel `raw_json` di `cache_progetti` e l'Explorer li mostra come figli del progetto nel gruppo "Sottofasi (WBS)" con i relativi valori nel pannello dettaglio. Se il dettaglio di un progetto non risponde (es. `TEST/00` → 404), il progetto resta in cache con `nodi: []`. L'entità `Nodo` esiste anche come API di sola lettura (`GET /Nodo/{id}`, `POST /Nodo?_op=search`); scrittura solo via `POST /Progetto` / `PUT /Progetto/{id}` includendo `nodi` (non usata dal portale).
- **Valori economici WBS in UI** (2026-12-21): in [lib/explorerTree.ts](lib/explorerTree.ts) ogni riga WBS mostra "Importo", "Costo eff.", "Costo ord." (più costo previsto, valore, importo previsto, margine solo se non zero) come sublabel e il valore principale come `amount` a destra; il nodo progetto, il gruppo "Sottofasi (WBS)" e il relativo dettaglio mostrano i totali aggregati dei nodi ("WBS - Importo/Costo effettivo/Costo ordinato/Costo previsto calcolato/Costo previsto manuale (totale)", sempre visibili anche a 0). `toText` ignora gli oggetti (niente `[object Object]`, es. `tipoPd`). Dati sorgente: solo il progetto `331-19` ha valori economici non nulli (3 nodi con `costoeffettivo=15`, `costoordinato=15`); tutti gli altri nodi hanno date nulle e importi/costi a 0: eventuali valori diversi vanno cercati in altre funzioni di Alyante non esposte da questo Web API.
- **Versamento ore** (implementato il 2026-12-21 su ambiente di test, richiesta utente): ambiente DB `BEPWATER` letto/scritto via `GESTIONALE_DB_*` in `.env.local`; il versamento è per **progetto/commessa → dipendente** con nodo WBS e attività; costo orario predefinito **10 €/h** (modificabile); contabilità popolata: valuta EURO, unità tempo 2 (ore), `INDTIPOVERS=2`, causale `COST`, PDC 80, conto origine `7200050000` (Salari e stipendi), conto destinazione `7200300000` (Altri costi del personale), stessi codici VDS; note e commessa opzionali salvate su `PD44_VERSORE`; tutti gli utenti possono caricare (portale senza autenticazione). Endpoint: `GET /api/wbs/ore?codProg=…`, `POST /api/wbs/ore`; pagina `/wbs/ore?codProg=…`. **Vincolo WBS (2026-12-21):** nodo e attività sono proposti solo fra i legami del piano WBS del gestionale (`PD0G_DISBAPROG`/`PD0H_LEGDISBAPROG`, `PD0H_INDTIPORIGA=1`); `SPPD_GANTTWBSDATA` aggancia i versamenti a quei legami con `PD44_CODNODO_PD0C` e `PD44_CODATTIVITA_PD0D`, quindi coppie non valide (es. `PROGETTO` + `INGEGNERIA`) restano in PD44 ma non compaiono nei consuntivi WBS: ora rifiutate con HTTP 400. Per i 5 progetti senza PD0G si usano nodi `PD0C_NODO` e attività di progetto. **Date locali (2026-12-21):** il driver mssql usa `useUTC: false`: `PD44_DATAREG` è data locale pura; senza questa opzione il 21/12/2026 00:00 diventava 20/12/2026 23:00 e la finestra "Interrogazione versamento tempi" (filtro Data registrazione 21/12/2026) non trovava nulla (verificato: 0 righe prima dell'aggiornamento; 2 righe / 3 h dopo aver corretto #44/#45 a `2026-12-21 00:00:00`). **Explorer (2026-12-21):** albero Progetti e pannello dettaglio mostrano ore e costo ore (sottotetichetta `Ore uomo … · Costo ore …`, campi `Ore uomo`/`Costo ore` e totali WBS); nuovo `GET /api/wbs/ore/summary` (aggregato per progetto e progetto+nodo, `getOreSummary` in lib) e arricchimento righe in `app/page.tsx` (`enrichProjectRowWithOre`); `lib/explorerTree.ts` aggiunge ore a `summarizeEconomics`/`summarizeWbsEconomics`/`buildNodeDetails`. Per progetti senza struttura WBS (es. `312-17`) il form propone nodi PD0C e attività generiche PD66 (AG1–AG4/ING); per quelli con PD0G solo i nodi con attività collegate e le attività del nodo. **Console progetto (2026-12-21):** dopo "Calcolo costi" le ore con coppia nodo/attività WBS valida entrano nel Costo effettivo: `PD0D_ATTIVITA.COSTOEFFETTIVO` INGEGNERIA 331-19 = 30,00 € (3 h × 10 €), `PD0C_NODO` PROG/COMMESSA/PROGETTO = 45,00 € (era 15). Progetti senza piano WBS (312-17) non attribuiscono il costo. **Nodo Ore di lavoro (2026-12-21):** creato in BEPWATER per tutti i 113 progetti (ditta 1 e 2) il nodo WBS `ORE_LAVORO` ("Ore di lavoro") con attività `ORE_LAVORO` e legame `PD0H_LEGDISBAPROG`; la maschera `/wbs/ore` ora lo propone come nodo predefinito. Re-sync `progetti` eseguito (110 ok): nodo in cache in 109 progetti su 110 (manca TEST/00, senza nodi dall'API). Tutti i 10 versamenti caricati (31 h, 310 €) sono ora su `ORE_LAVORO`/`ORE_LAVORO`: 312-17 15 h, 333-19 7 h, 331-19 3 h, 362-22 3 h, 339-21 2 h, 336-20 1 h. Va rilanciato "Calcolo costi" per far spostare i costi (PD0C/PD0D) su ORE_LAVORO: al 15:25 PD0C 331-19 PROG=45, ORE_LAVORO=0 in attesa di ricalcolo.
- **Storage:** `SYNC_STORAGE_PROVIDER` deve essere vuoto o `sqlserver`; qualunque altro valore produce l'errore "Storage provider non supportato: usare SYNC_STORAGE_PROVIDER=sqlserver".

### Documenti

- Documenti per cliente/fornitore caricati con query mirate, pagine da 500 righe, fallback protetti e post-filtro contestuale; filtri SQL con vincolo `tipoCf`.
- Ultimo fix (30/03/2026): stabilità della visibilità documenti dopo riavvio del servizio — dettagli in [soluzione.md](soluzione.md).

## 5) Configurazione

- Copiare [.env.example](.env.example) in `.env.local` (ignorato da git) e sostituire i segnaposto. Nessuna credenziale reale nei file tracciati.
- Riferimento variabili e chiamate API: [docs/AMBIENTE_UNICO_RIFERIMENTO.md](docs/AMBIENTE_UNICO_RIFERIMENTO.md).
- Bootstrap DB una tantum: creare il database (default `TSApiLocalCache`) ed eseguire [sql/sqlserver/001_init.sql](sql/sqlserver/001_init.sql).
- Le modifiche di schema (nuove tabelle/indici) vanno applicate con un login che abbia permessi DDL (es. `sqlcmd -S localhost -d TSApiLocalCache -E -i sql\sqlserver\001_init.sql` come amministratore Windows): l'utente applicativo `tsapi_app` non ha il permesso `CREATE TABLE`.

## 6) Avvio e controlli

Vedi [README.md](README.md#avvio-e-arresto) per script di controllo e comandi. Verifiche rapide: `GET /api/local/meta`, `GET /api/sync/history`, `GET /api/local/clienti?pageSize=20`.

## 7) Verifiche e qualità

- Ultime verifiche dichiarate nei commit del 29–30/03/2026: `npm run lint` OK, `npm run build` OK, sync end-to-end su SQL Server OK. Conteggi di riferimento (snapshot non garantito nel tempo): `cache_clienti` 107, `cache_fornitori` 523, `cache_articoli` 5224, `cache_ordini` 11291, `cache_righe_ordine` 61126 — fonti [soluzione.md](soluzione.md), [docs/PROJECT_HISTORY_COMPLETE.md](docs/PROJECT_HISTORY_COMPLETE.md), [docs/activity-log.md](docs/activity-log.md).
- Verifica del 2026-12-21: `npm run build` OK dopo il fix di tipo in [app/page.tsx](app/page.tsx) (`targetedFilters: Record<string, string>`). Con Node v24.22.3 il binario nativo `@next/swc-win32-x64-msvc` non si carica e Next usa il fallback WASM (build più lenta, esito OK).
- Stato runtime al 2026-12-21: server di produzione avviato su porta 3000 (tutte le interfacce, raggiungibile su localhost, 10.0.0.55, 10.0.0.57 e 11.0.0.81). Sync completa di baseline eseguita con successo (job `sync_1797846963064`, 0 errori, ~99 minuti) quando il gestionale è tornato raggiungibile su `192.168.178.74:9080` (via VPN) e su `miorouter.homeip.net:9080` (URL in `.env.local`). Conteggi in cache verificati via API: clienti 107, fornitori 523, articoli 5224, ordini 11291, righeOrdine 61126 (78.271 righe totali), coerenti con lo snapshot di marzo 2026.
- Test di importazione `progetti` del 2026-12-21: job `sync_resource_progetti_1797849962640` (`scope.type=resource`, `syncMode=full`), esito `success`, **110 progetti** importati (0 errori, 0 senza codice). Verifiche: `/api/local/progetti` count 110; filtro `descrprog=MARINCO` → 35, `codProg=312` → 1 (`312-17`), `codCliCg44=6` → 38; UI Explorer: voce "Progetti" con badge 110 e ricerca "KARA" funzionante.
- Test di importazione `progetti` **con WBS** del 2026-12-21: job `sync_resource_progetti_1797850426838` (`scope.type=resource`, `syncMode=full`), esito `success`, 110 progetti, 0 errori, ~6 secondi. Verifiche: **1.243 nodi WBS** importati su **109 progetti** (somma dei `nodi` in `cache_progetti.raw_json` e via API; es. `325-18` ha 15 nodi, `MARINCO-RICAMBI` 51); `TEST/00` senza nodi (dettaglio 404, gestito). Valori reali presenti: progetto `331-19` nodi `COMMESSA`, `PROG`, `PROGETTO` con `costoeffettivo=15` e `costoordinato=15`. Verifica UI: albero `331-19 → Sottofasi (WBS) → COMMESSA - COMMESSA` e dettaglio con "Costo effettivo 15", "Costo ordinato 15", valuta EURO, aliquota IVA 22.
- **Versamento ore — test del 2026-12-21:** `npx tsc --noEmit` e `npm run build` OK; server riavviato. `GET /api/wbs/ore?codProg=331-19` → 7 dipendenti, 6 nodi del piano WBS (`COMMESSA`,`POST_V`,`PROG`,`PROGETTO`,`PV_INT`,`SPESE`), attività per nodo: `PROG` → `ACQUISTI`,`INGEGNERIA`,`SUPERV_COSTRUZ`; `PV_INT` → `SUPERV_AVVIAM`. Primi test inseriti con coppie nodo/attività non previste (`COMMESSA`/`PROGETTO` + `INGEGNERIA`) → visibili in PD44 e in `VPDS_RISORSEATT` ma **non** nei consuntivi WBS (join `SPPD_GANTTWBSDATA` su legami `PD0G/PD0H`): rimossi (ID 37/38 e relative righe `VC6A_LNKTAB`). Reinseriti da API con coppia valida `PROG` + `INGEGNERIA`: ID **44** (2 h, 20 €) e **45** (1 h, 10 €), dip. `001`, costo 10 €/h, note salvate; verificati causale `COST`, conti `7200050000` → `7200300000`, PDC/VDS 80, UM 2, `INDTIPOVERS=2`, righe `VC6A_LNKTAB`; query di verifica sui legami WBS: 2 righe / 3 ore. Coppia non valida `PROGETTO` + `INGEGNERIA` → HTTP 400; nodo inesistente → HTTP 400. GET: 2 versamenti, 3 h, 30 €, `perNodo` → `PROG` 3 h / 30 €. Vista `/wbs?codProg=331-19`: riga `PROG` Ore uomo 3 / Costo ore 30 €; totale 3 h / 30 €. **Fix data (2026-12-21):** #44/#45 avevano `PD44_DATAREG = 2026-12-20 23:00:00` (UTC) → corretti a `2026-12-21 00:00:00`; un POST di verifica (#46) dopo `useUTC:false` ha salvato `2026-12-21 00:00:00` (poi rimosso con la riga `VC6A_LNKTAB`); query per il 21/12/2026: 2 righe / 3 ore. Server riavviato (PID 15912), `tsc` e build OK. **Explorer/312-17 (2026-12-21):** `GET /api/wbs/ore/summary` → byProg 312-17 = 2 h / 20 €, 331-19 = 3 h / 30 €; albero Explorer: 312-17 "Ore uomo 2 h · Costo ore 20,00 €", 331-19 "… Ore uomo 3 h · Costo ore 30,00 €", anche 333-19 (7 h), 336-20 (1 h), 339-21 (2 h), 362-22 (3 h); dettaglio 312-17: ORE UOMO 2 h, COSTO ORE 20,00 €, WBS - ORE UOMO (TOTALE) 2 h. Form 312-17 (wbsLinked=false): nodo PROGETTO + attività AG1–AG4/ING disponibili. Riallineate di +1 h le date dei versamenti caricati dal portale prima del fix UTC (ID 39–43: es. 333-19 #41 → 16/12/2026, gli altri → 21/12/2026).
- **Test automatici: assenti** (nessuno script `test` in `package.json`, nessun file di test nel repository). Coerente con il backlog `S1-T3` ("hardening test regressione") ancora da fare.

## 8) Backlog aperto (da riconciliare con il codice)

Backlog storico completo nel [vecchio handover archiviato](docs/archive/DEVELOPMENT_STATE_2026-03-28.md). Verifica testuale sul codice al 2026-12-21: le entità `DestinatarioMG`, `ListinoArticoloLI`, `DepositoMG`, `AnagraficaGenerale`, `ClienteFornitoreArticoloMG` non compaiono → funzionalità non implementate.

- Lookup destinatari (`DestinatarioMG`) — da fare.
- Ricerca listini articolo (`ListinoArticoloLI`) — da fare.
- Lookup depositi/magazzini (`DepositoMG`) — da fare.
- Anagrafica estesa clienti/fornitori (`Anagrafica`) — da fare.
- Relazione cliente-fornitore-articolo (`ClienteFornitoreArticoloMG`) — da fare.
- Workflow documento approve/decline e ricalcolo giacenze: operazioni write, richiedono feature flag, conferma e audit — da fare.
- **Ore uomo per progetto (aperto):** il Web API Alyante non espone il versamento tempi; l'analisi del DB `BEPWATER` (`192.168.178.74`) ha individuato `PD44_VERSORE`, i modelli `PD4A–PD4D` e le SP `SPVC_TEST_VERSAMENTI` / `SPVC_UPD_VERSAMENTI` (solo 6 righe test, progetto `TEST/00`). Strategia e dettagli in [docs/STRATEGIA_ORE_PROGETTI.md](docs/STRATEGIA_ORE_PROGETTI.md); implementazione non ancora avviata.
- Hardening con test automatici (`S1-T3`) — da fare.

## 9) Mappa dei documenti

| File | Ruolo | Stato |
|---|---|---|
| [README.md](README.md) | Guida operativa | Attuale |
| [DEVELOPMENT_STATE.md](DEVELOPMENT_STATE.md) | Questo documento: stato tecnico corrente | Attuale |
| [soluzione.md](soluzione.md) | Post-mortem ultimo fix stabilità documenti | Attuale |
| [docs/AMBIENTE_UNICO_RIFERIMENTO.md](docs/AMBIENTE_UNICO_RIFERIMENTO.md) | Riferimento ambiente, variabili e API | Attuale |
| [docs/STRATEGIA_ORE_PROGETTI.md](docs/STRATEGIA_ORE_PROGETTI.md) | Analisi DB BEPWATER e strategia caricamento ore WBS per dipendente/risorsa | Attuale (analisi) |
| [docs/api-specs-summary.md](docs/api-specs-summary.md) | Sintesi catalogo API Alyante | Riferimento |
| [docs/PROJECT_HISTORY_COMPLETE.md](docs/PROJECT_HISTORY_COMPLETE.md) | Storia cronologica | Storico (agg. 30/03/2026) |
| [docs/activity-log.md](docs/activity-log.md) | Log attività | Storico (agg. 30/03/2026) |
| [docs/sviluppi futuri.md](docs/sviluppi%20futuri.md) | Proposta "TS-API Nexus" | **Proposta non approvata** |
| [docs/archive/](docs/archive/) | Setup iniziale, readiness SQL, vecchio handover | Archivio |

## 10) Nota sicurezza (2026-12-21)

- Credenziali reali (gestionale e utenza SQL applicativa) erano presenti in file tracciati (`.env.example`, `docs/AMBIENTE_UNICO_RIFERIMENTO.md`, `DEVELOPMENT_STATE.md`, `PROJECT_SETUP.md`). Il 2026-12-21 sono state rimosse dall'albero di lavoro e sostituite con segnaposto.
- Le credenziali **restano nella storia git** (commit precedenti): ruotare le credenziali esposte (gestionale e utenza SQL) e aggiornare `.env.local`. La rotazione non è stata eseguita in questa sede.
