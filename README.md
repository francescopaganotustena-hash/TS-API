# TS-API Portal - Guida operativa

Portale locale per esplorare dati Alyante (`clienti`, `fornitori`, `articoli`, `ordini`, `righeOrdine`, `progetti`) con cache SQL Server e sincronizzazione controllata.

- Questo README è la **guida operativa** (configurazione, avvio, uso quotidiano, API, troubleshooting).
- Lo **stato tecnico corrente** è in [DEVELOPMENT_STATE.md](DEVELOPMENT_STATE.md).
- La mappa completa dei documenti (attuali, storici, proposte) è in fondo a questo file.

## Prerequisiti

- Node.js 20+
- SQL Server locale attivo
- File `.env.local` configurato (non tracciato da git)
- Database cache con schema applicato (una tantum): creare il database (default `TSApiLocalCache`) ed eseguire [sql/sqlserver/001_init.sql](sql/sqlserver/001_init.sql)

## Configurazione ambiente

Copiare `.env.example` in `.env.local` e sostituire i segnaposto con i valori reali. Non inserire credenziali in file tracciati da git.

Variabili principali:

- `GESTIONALE_API_URL`, `GESTIONALE_USERNAME`, `GESTIONALE_PASSWORD`, `GESTIONALE_AUTH_SCOPE`
- `SYNC_STORAGE_PROVIDER=sqlserver` — unico provider supportato (il vecchio valore `json` non è più accettato: il backend risponde con errore)
- `SQLSERVER_CONNECTION_STRING`, `SQLSERVER_SCHEMA=dbo`
- `SQLSERVER_REQUEST_TIMEOUT_MS`, `SQLSERVER_CONNECTION_TIMEOUT_MS`
- `SYNC_INCREMENTAL_ENABLED` (default `false`)
- `SYNC_ON_DEMAND_ENABLED` (default `false`)
- tuning opzionale on-demand: `SYNC_ON_DEMAND_ATTACH_WAIT_MS`, `SYNC_ON_DEMAND_PAGE_SIZE`, `SYNC_ON_DEMAND_MAX_PAGES`, `SYNC_ON_DEMAND_LOCK_TTL_MS` (valori di default in [.env.example](.env.example))

## Avvio e arresto

### Script di controllo (consigliati su Windows)

- `tools\server-control\start-server.cmd` — avvia `npm run dev` in background sulla porta 3000; se il portale risponde già, non fa nulla.
- `tools\server-control\stop-server.cmd` — ferma solo i processi Node avviati da questo progetto.

### Comandi manuali

```powershell
cd <PROJECT_ROOT>
npm install
npm run build
npm run start
```

Sviluppo:

```powershell
npm run dev
npm run dev:clean -- -p 3000   # pulisce .next e avvia in dev
```

Aprire `http://localhost:3000`.

## Uso quotidiano

1. Avvia l'applicazione.
2. Vai alla pagina Sync e lancia una sincronizzazione completa (prima volta: `scope.type=full`, `syncMode=full`).
3. Attendi il completamento del job.
4. Torna all'Explorer e naviga l'albero.

## Vista WBS in stile Excel

Dalla pagina Progetti dell'Explorer selezionare un progetto (o un suo nodo WBS): compare il link **"Apri vista WBS (Excel)"** (in testata e nel pannello dettaglio). La vista è anche raggiungibile direttamente con `/wbs?codProg=<codice>` (es. `/wbs?codProg=331-19`).

- **Griglia:** tutte le colonne WBS (Codice WBS, Descrizione, Descrizione estesa, Ditta, date previste/pianificate/effettive, costi previsti/effettivo/ordinato, importi/valore, margine %, durata, valuta, aliquota IVA, flag) con pannello **Colonne** mostra/nascondi e "Ripristina predefinite".
- **Excel-like:** prima colonna (Codice WBS) e intestazioni bloccate, colonne ridimensionabili trascinando il bordo dell'intestazione, ordinamento cliccando le intestazioni (ASC/DESC), filtro rapido sulle righe, riga **TOTALE** in fondo (somma dei nodi filtrati), strip con i totali di progetto.
- **Drilldown:** click su una riga → dettaglio del nodo WBS nel pannello laterale (tutti i campi + Raw JSON).
- **Export Excel/CSV:** pulsante "Esporta Excel/CSV" → file `WBS_<codice>.csv` (separatore `;`, decimali con virgola, BOM UTF-8) con le sole colonne visibili, le righe filtrate/ordinate e la riga totale.
- **API:** il filtro esatto `codProgExact` su `GET /api/local/progetti?codProgExact=<codice>` alimenta la vista.

## Versamento ore (progetto/WBS → dipendente)

La connessione al DB gestionale Alyante è configurata in `.env.local` con le variabili `GESTIONALE_DB_SERVER`, `GESTIONALE_DB_PORT`, `GESTIONALE_DB_NAME` (`BEPWATER`), `GESTIONALE_DB_USER`, `GESTIONALE_DB_PASSWORD` (segnaposto in `.env.example`; nessuna credenziale in git). Il login usato scrive sul DB gestionale: usare solo in ambiente di test.

- **Accesso:** dalla vista WBS → pulsante **"Carica ore"** → `/wbs/ore?codProg=<codice>` (anche dal pannello dettaglio dell'Explorer).
- **Maschera:** selettore **Progetto / Commessa** → **Dipendente** (`PD06_DIPENDENTI`), poi **Nodo WBS** (i nodi del piano WBS del progetto, `PD0G_DISBAPROG`) e **Attività** (obbligatoriamente una di quelle collegate a quel nodo in `PD0H_LEGDISBAPROG`, `PD0H_INDTIPORIGA=1`), data, **ore decimali**, **costo orario €/h (predefinito 10 €)**, commessa opzionale, note. Importo calcolato = ore × costo. Tutti gli utenti del portale possono caricare (il portale non ha autenticazione).
- **Vincolo WBS:** il consuntivo WBS/Gantt di Alyante (`SPPD_GANTTWBSDATA`) aggancia i versamenti tramite `PD44_CODNODO_PD0C = nodo` e `PD44_CODATTIVITA_PD0D = attività` solo per le coppie presenti nei legami `PD0G/PD0H`; con una coppia non prevista (es. nodo `PROGETTO` + attività `INGEGNERIA`, che in 331-19 è collegata al nodo `PROG`) il versamento esiste in PD44 ma non compare nei consuntivi WBS. Il form propone solo le attività del nodo scelto e l'API rifiuta le coppie non valide (HTTP 400). Per i progetti senza struttura PD0G (es. `312-17`, che ha solo il nodo `PROGETTO`) il form usa i nodi `PD0C_NODO` e le attività generiche `PD66_ATTIVITAGEN` (AG1–AG4/ING): il form non resta bloccato.
- **Date locali:** la connessione mssql usa useUTC: false perché PD44_DATAREG è una data locale pura (es. 2026-12-21 00:00:00). Senza questa opzione node-mssql/tedious la convertiva in UTC (2026-12-20 23:00:00) e la finestra **Interrogazione versamento tempi** con filtro Data registrazione vers. 21/12/2026 non trovava nulla; ora i versamenti #44/#45 hanno PD44_DATAREG = 2026-12-21 00:00:00.
- **Scrittura:** validazione con `SPVC_TEST_VERSAMENTI` (codici errore Alyante mappati in messaggi) e inserimento transazionale con `SPVC_UPD_VERSAMENTI` in `PD44_VERSORE` (+ riga di collegamento `VC6A_LNKTAB`); note e commessa aggiornate sullo stesso record. Il campo codice progetto di PD44 (`PD44_CODPROG_PD14`) riferisce `PD68_PROGETTI.PD68_CODPROG`.
- **Contabilità popolata automaticamente:** valuta `EURO`, unità tempo `2` (ore), `INDTIPOVERS=2`, causale `COST` (Costo generico), `PDC=80`, conto origine `7200050000` (Salari e stipendi), conto destinazione `7200300000` (Altri costi del personale), stessi codici per i campi VDS.
- **Lettura:** `GET /api/wbs/ore?codProg=<codice>` restituisce dipendenti, nodi WBS, attività, versamenti, totali per nodo/dipendente; `POST /api/wbs/ore` registra un versamento. La vista `/wbs` mostra le colonne **Ore uomo** e **Costo ore** per nodo e i totali di progetto.
- **Explorer Progetti (ore):** l'albero Progetti mostra nella sottoetichetta `Ore uomo X h · Costo ore € …` (progetto, nodo e gruppo "Sottofasi (WBS)"); il pannello dettaglio mostra `Ore uomo`, `Costo ore`, `WBS - Ore uomo (totale)`, `WBS - Costo ore (totale)`. Dati da `GET /api/wbs/ore/summary` (aggregato per progetto e per progetto+nodo).
- **Console progetto — costo ore:** dopo il comando **Calcolo costi** del gestionale (Console progetto → Situazione → Costi/ricavi) il costo delle ore con nodo+attività WBS validi entra nel **Costo effettivo**: verificato su 331-19 dopo i versamenti #44/#45 (PROG + INGEGNERIA): `PD0D_ATTIVITA.INGEGNERIA.COSTOEFFETTIVO` = 30,00 €; `PD0C_NODO` PROG/COMMESSA/PROGETTO `COSTOEFFETTIVO` da 15 a 45,00 € (`COSTOORDINATO` invariato). Per i progetti senza piano WBS (es. 312-17: PD0G/PD0H/PD0D vuote, ore su attività generica AG1) il costo non viene attribuito alla WBS.
- **Nodo "Ore di lavoro":** creato il 21/12/2026 in BEPWATER per tutti i **113 progetti** (110 ditta 1 + 3 ditta 2): nodo WBS `ORE_LAVORO` (descrizione "Ore di lavoro") in `PD0C_NODO` + `PD0G_DISBAPROG` e attività di progetto `ORE_LAVORO` in `PD0D_ATTIVITA` collegata al nodo in `PD0H_LEGDISBAPROG` (`PD0H_INDTIPORIGA=1`); costi/durata a 0. La maschera `/wbs/ore` ora lo propone come **nodo predefinito**; dopo il re-sync `progetti` (110) il nodo compare in 109 cache (TEST/00 non ha nodi dall'API) e nella vista WBS/Explorer. Per l'attribuzione nel Costo effettivo serve "Calcolo costi". Tutti i versamenti caricati (10 righe, 31 h, 310 €: 312-17 15 h, 333-19 7 h, 331-19 3 h, 362-22 3 h, 339-21 2 h, 336-20 1 h) sono ora su `ORE_LAVORO`/`ORE_LAVORO`: per allineare i costi su Ore di lavoro va rilanciato "Calcolo costi".
- **Dati di prova inseriti:** progetto `331-19` → due versamenti di test su nodo `PROG` e attività `INGEGNERIA`, dipendente `001`, 2 h + 1 h a 10 €/h (ID 44 e 45); ore e costo compaiono anche nella vista WBS sul nodo `PROG` (3 h / 30 €). I precedenti test con nodo `COMMESSA`/`PROGETTO` (coppia non valida) sono stati rimossi.

## Sync: modalità e rollback

- **Full manuale (default):** unica modalità attiva se i flag non sono impostati.
- **Incrementale:** con `SYNC_INCREMENTAL_ENABLED=true` il backend usa un delta basato sull'ultima sync riuscita; se il flag è `false` la richiesta incremental viene eseguita come full con un warning.
- **Scope:** `scope.type=full` oppure `scope.type=resource` con `scope.resource` tra `clienti|fornitori|articoli|ordini|righeOrdine|progetti`; `scope.trigger` = `manual|read-through`.
- **Progetti:** la sync arricchisce ogni progetto con il dettaglio `GET /Progetto/{codProg}` per importare i **nodi WBS** (`nodi`, array di `NodoPDDTO`) con tutti i valori (date, costi, importo, margine, valuta…), salvati nel `raw_json` di `cache_progetti` e mostrati nell'Explorer sotto "Sottofasi (WBS)". Ogni riga WBS mostra i valori economici (Importo, Costo eff., Costo ord. e, se valorizzati, costo previsto, valore, importo previsto, margine); le righe progetto e i dettagli mostrano i totali WBS. L'API `Progetto` non espone un campo data, quindi la richiesta incrementale per `progetti` ripiega automaticamente su una sync completa (con messaggio nel job). Gli altri sync incrementali restano invariati.
- **On-demand (read-through):** con `SYNC_ON_DEMAND_ENABLED=true` le `GET /api/local/[resource]` possono avviare/attendere una sync di risorsa quando la cache è stale (TTL: clienti/fornitori/progetti 24h, articoli 6h, ordini/righeOrdine 15min). Disattivato di default.
- **Limiti:** `pageSize` sync default 100 (min 25, max 1000); `maxPages` default 1000 (max 5000); `overlapHours` default 24 (1..168). Un solo job attivo alla volta; i job rimasti attivi oltre 10 minuti vengono marcati interrotti all'avvio successivo.
- **Rollback incrementale:**
  1. Imposta `SYNC_INCREMENTAL_ENABLED=false`.
  2. Avvia una sync completa manuale (o forza `syncMode=full` in `POST /api/sync/start`).
  Comportamento atteso: il backend ignora le richieste incremental; i job in corso non cambiano modalità; la sync successiva riallinea tutto con una full.
- **Rollback on-demand:**
  1. Imposta `SYNC_ON_DEMAND_ENABLED=false`.
  2. Continua a usare `scope=full` per le sync manuali.
  Comportamento atteso: le GET locali servono solo la cache senza avviare sync automatiche.

## API locali utili

- `GET /api/local/clienti?...`
- `GET /api/local/fornitori?...`
- `GET /api/local/articoli?...`
- `GET /api/local/ordini?...`
- `GET /api/local/righeOrdine?...`
- `GET /api/local/progetti?...`
- `GET /api/local/meta`
- `POST /api/sync/start`
- `POST /api/sync/cancel`
- `GET /api/sync/status/{jobId}`
- `GET /api/sync/history`
- `GET/POST /api/dati` (accesso diretto/legacy al gestionale)

Dettagli su parametri e payload: [docs/AMBIENTE_UNICO_RIFERIMENTO.md](docs/AMBIENTE_UNICO_RIFERIMENTO.md).

## Verifiche rapide

```powershell
Invoke-WebRequest http://localhost:3000
Invoke-RestMethod "http://localhost:3000/api/local/clienti?ambiente=1&utente=TeamSa&azienda=1&pageSize=20"
Invoke-RestMethod "http://localhost:3000/api/local/meta"
```

## Troubleshooting

- **UI vuota, incoerente o errori cache `.next`:** usa `tools\server-control\stop-server.cmd`, poi:

```powershell
npm run dev:clean -- -p 3000
# oppure
Remove-Item -Recurse -Force .next
npm run build
npm run start
```

  Non terminare tutti i processi `node` della macchina: lo script di stop ferma solo i processi del progetto.

- **Sync bloccata:** controlla `/api/sync/history`, rilancia la sync; se appare "Limite pagine raggiunto", aumenta `maxPages` nella richiesta.
- **Dati articolo senza codice:** verifica `cache_articoli.codice_articolo` in SQL e rilancia una sync completa.
- **Errore "Storage provider non supportato":** imposta `SYNC_STORAGE_PROVIDER=sqlserver`.

## Checklist rollout / rollback

1. Esegui una sync completa di baseline.
2. Abilita `SYNC_INCREMENTAL_ENABLED=true` solo in ambiente controllato.
3. Abilita `SYNC_ON_DEMAND_ENABLED=true` solo dopo baseline valida e verifica dei TTL.
4. Controlla job e conteggi dopo il primo delta.
5. In caso di anomalie disabilita i flag e rilancia una sync completa.

## Documentazione

| Documento | Contenuto | Stato |
|---|---|---|
| [README.md](README.md) | Questa guida operativa | Attuale |
| [DEVELOPMENT_STATE.md](DEVELOPMENT_STATE.md) | Stato tecnico corrente (handover) | Attuale |
| [soluzione.md](soluzione.md) | Post-mortem ultimo fix stabilità documenti (30/03/2026) | Attuale |
| [docs/AMBIENTE_UNICO_RIFERIMENTO.md](docs/AMBIENTE_UNICO_RIFERIMENTO.md) | Riferimento ambiente, variabili e chiamate API | Attuale |
| [docs/api-specs-summary.md](docs/api-specs-summary.md) | Sintesi del catalogo API Alyante | Riferimento |
| [docs/PROJECT_HISTORY_COMPLETE.md](docs/PROJECT_HISTORY_COMPLETE.md) | Storia cronologica del progetto | Storico (agg. 30/03/2026) |
| [docs/activity-log.md](docs/activity-log.md) | Log attività | Storico (agg. 30/03/2026) |
| [docs/sviluppi futuri.md](docs/sviluppi%20futuri.md) | Proposta "TS-API Nexus" | **Proposta non approvata** |
| [docs/archive/](docs/archive/) | Documenti superati (setup iniziale, readiness SQL, vecchio handover) | Archivio |
