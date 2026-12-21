# Activity Log - Analisi API Alyante

## Data: 27 Marzo 2026

### Attività Svolta: Analisi Progetto TS-API e Recupero Specifiche API

#### Obiettivo
Analizzare il progetto TS-API Portal e recuperare le specifiche delle API dal gestionale Alyante per consentire lo sviluppo di un portale di integrazione.

#### Azioni Eseguite

1. **Analisi della Struttura del Progetto**
   - Esaminato `package.json` per dipendenze e script
   - Letto `PROJECT_SETUP.md` per documentazione esistente
   - Analizzati i componenti React:
     - `app/layout.tsx` - Layout principale
     - `app/page.tsx` - Pagina home
     - `components/SearchForm.tsx` - Form di ricerca
     - `components/DataTable.tsx` - Tabella dati
   - Esaminato `lib/api.ts` - Layer API
   - Controllati file di configurazione:
     - `next.config.ts`
     - `tailwind.config.ts`
     - `tsconfig.json`

2. **Recupero Specifiche API dal Gestionale**
   - Connesso a: `http://<host>:<porta>` (host reale non riportato in questo documento)
   - Recuperato Swagger UI da: `/api/swagger/docs/index.html`
   - Scaricato specifiche JSON da: `/api/swagger.json`
   - File salvato localmente: `swagger-api.json`

3. **Analisi delle API Disponibili**
   - Identificato pattern URL: `/v1/{ambiente}/{verticale?}/{Entita}/{id}`
   - Mappate tutte le operazioni CRUD supportate
   - Catalogate 60+ entità disponibili raggruppate per categoria:
     - Contabilità (CO)
     - Anagrafiche
     - Gestione Documenti (MG)
     - Clienti/Fornitori (MG)
     - Articoli/Magazzino (MG)
     - Produzione (PD)
     - WMS
     - Varie (License, Job, Lookup, etc.)

4. **Documentazione Creata**
   - `docs/api-specs-summary.md` - Specifiche complete API Alyante
   - `docs/activity-log.md` - Questo file di log

#### Risultati Ottenuti

| Elemento | Dettaglio |
|----------|-----------|
| API Base URL | `http://<host>:<porta>/api` (valore reale in `.env.local`) |
| Swagger Version | 2.0 |
| Entità Totali | 60+ |
| Operazioni per Entità | GetById, Search, Create, Update, Delete, Validate, ValidateProperties |
| File Specifiche | `swagger-api.json` |

#### Entità Principali Identificate

**Contabilità:**
- ContoPdcCG, GruppoPdcCG, Azienda, Iva, ValutaCO, SedeCO

**Anagrafiche:**
- AnagraficaGenerale, Banca, Agenzia

**Gestione Documenti:**
- DocumentoTestata, DocumentoRiga, AnagraficaDocumentoDitta

**Clienti/Fornitori:**
- ClienteFornitore, Agente, Destinatario

**Articoli/Magazzino:**
- Articolo, Categoria, Famiglia, Giacenza, ListinoArticolo

**Produzione:**
- Commessa, Progetto, McProductionOrder, McStock

#### Prossimi Passi Raccomandati

1. **Configurazione Ambiente**
   ```env
   GESTIONALE_API_URL=http://<host>:<porta>/api
   GESTIONALE_API_KEY=<api-key>
   ```

2. **Selezione Entità per MVP**
   - Scegliere 2-3 entità per iniziare (es. ClienteFornitoreMG, Articolo)

3. **Sviluppo Componenti**
   - Personalizzare `SearchForm.tsx` con campi entità-specifici
   - Configurare `DataTable.tsx` con colonne appropriate
   - Implementare chiamate API in `lib/api.ts`

4. **Autenticazione**
   - Implementare meccanismo di autenticazione per chiamate al gestionale

#### Note Tecniche

- Le API utilizzano `SearchGroupDTO` per tutte le operazioni di ricerca
- Il parametro `ambiente` è obbligatorio in tutte le chiamate
- Il parametro `verticale` è opzionale per supporto multi-tenancy
- Tutte le entità supportano validazione lato server

#### File Correlati

- `swagger-api.json` - Specifiche complete OpenAPI/Swagger
- `docs/api-specs-summary.md` - Documentazione sintetica API
- `docs/activity-log.md` - Questo file

---
*Attività completata con successo. Tutte le specifiche API sono state recuperate e documentate.*
---

## Nota Operativa: Incremental Sync e Rollback

### Flag di configurazione

- `SYNC_INCREMENTAL_ENABLED=false` di default.
- `SYNC_ON_DEMAND_ENABLED=false` di default.
- Se impostato a `true`, il backend puo esporre la modalita incrementale.
- Se il flag e `false`, ogni richiesta incremental deve ricadere su una sync completa.
- Il primo MVP scope-based riguarda solo `scope=resource`.

### Strategia di rollback

1. Disabilitare subito `SYNC_INCREMENTAL_ENABLED`.
2. Forzare una sync completa manuale con `syncMode=full`.
3. Considerare il job in corso come non modificabile: la modalita non cambia a runtime.
4. Attendersi che il job successivo riallinei completamente cache e metadati.
5. Disabilitare `SYNC_ON_DEMAND_ENABLED` se si vuole tornare al solo flusso manuale.

### Checklist rapida

1. Validare la baseline con una sync completa prima del rollout.
2. Abilitare l'incrementale solo in ambiente controllato.
3. Abilitare `SYNC_ON_DEMAND_ENABLED` solo dopo il supporto backend per lo scope mirato.
4. Controllare conteggi e job history dopo il primo delta.
5. In caso di anomalie, spegnere il flag e rilanciare una full sync.

---

## Data: 29 Marzo 2026

### Stato Sviluppi - Sessione Operativa

#### Sincronizzazione

- Corretto `scope=resource + incremental` per usare baseline per-risorsa (`resources[resource].updatedAt`) con fallback controllato.
- Corretto `scope=full + incremental`: ora considera anche baseline generate da sync ristrette; fallback full solo sulle risorse senza baseline valida.
- Aggiornata UX pagina Sync:
  - terminologia semplificata (`Ambito`, `Strategia sync`, `Differenziale`, `Ricarica completa`);
  - tooltip informativi su `Ambito`, `Strategia`, `Overlap`;
  - rimosso pulsante `Comprimi` in questo flusso;
  - aggiunto pulsante `Torna alla home` in testata.
- Gestito caso operativo di job "zombie" rimasto `running` dopo riavvii, con sblocco manuale e rilancio test.

#### Explorer e Dati Documento

- Risolto errore SQL su filtri numerici grandi (`numReg` oltre `INT`): binding ora usa `BIGINT` quando necessario.
- Corretto mapping nominativo cliente/fornitore nei documenti:
  - eliminata collisione `cliFor` vs `idCliFor`;
  - risoluzione contestuale nome in vista clienti/fornitori.
- Aggiunta visualizzazione nome accanto a `Cliente/Fornitore` nella lista documenti.
- Abilitati importi documento anche quando la testata non li espone:
  - calcolo da `righeOrdine` (somma `importo`) in lettura locale ordini.

#### Simulazioni Documento

- Aggiunta pagina `Fattura Simulata` con apertura in nuovo tab dal pannello dettaglio.
- Aggiunta pagina `Ordine Simulato` con apertura in nuovo tab.
- Aggiunta pagina `DDT Simulato` (fornitori) con apertura in nuovo tab.
- Corretto errore di hydration nella pagina fattura simulata (gestione parametro `numReg` lato client con `useSearchParams`).

#### Esito Verifiche

- `npm run lint` superato dopo ogni modifica principale.
- Verificata esecuzione reale di sync incrementali su risorse multiple.
- Verificato fallback per-risorsa durante sync globale incrementale.

---

## Data: 29 Marzo 2026 (aggiornamento serale)

### Ultime Fix Stabilita Dati Documenti

#### Problema osservato

- Sotto alcuni fornitori comparivano ancora fatture/DDT non coerenti con il soggetto selezionato.
- Causa principale: collisioni su codici `cliFor` tra anagrafiche clienti e fornitori, con campi documento non sempre uniformi (`cliforfatt`, `cliForDest`, `clienteFornitoreMG.cliFor`).

#### Correzioni applicate

1. **Filtro UI contestuale rafforzato**
   - Post-filtro sempre applicato nel caricamento documenti per cliente/fornitore.
   - Eliminato uso ambiguo di `cliForDest` nel flusso fornitori come fallback primario.
   - Aggiunta validazione supplementare per `tipoCf` e, in fallback, confronto su ragione sociale.

2. **Blindatura backend su query locali ordini (fix strutturale)**
   - Nel motore query SQL locale, i filtri documento ora includono anche il tipo soggetto:
     - `cliforfatt` -> vincolato a `tipoCf=1` (fornitore)
     - `cliForDest` -> vincolato a `tipoCf=0` (cliente)
   - Questo riduce il rischio che future sync reintroducano contaminazioni tra documenti clienti/fornitori.

3. **Verifica operativa**
   - Eseguiti test API locali con filtri dedicati.
   - `npm run lint` superato dopo le modifiche.

#### Esito

- La logica documenti e ora piu robusta sia lato UI che lato backend.
- Il comportamento resta stabile anche con nuove sincronizzazioni, grazie al vincolo per `tipoCf` in query.

---

## Data: 29 Marzo 2026 (chiusura UI/Build)

### Hardening finale interfaccia e pagine simulate

- Esteso hardening anti-overflow su pannelli Explorer:
  - dettaglio nodo (`DetailPanel`)
  - albero documenti (`TreeExplorer`)
  - sidebar risorse (`ResourceSidebar`)
  - tabella dati (`DataTable`)
- Corretto routing/build delle pagine simulate (`fattura`, `ordine`, `ddt`) rimuovendo dipendenza da `useSearchParams` in render.
- Validazione finale eseguita:
  - `npm run lint` OK
  - `npm run build` OK (dopo pulizia cache `.next`)

---

## Data: 30 Marzo 2026

### Stabilita documenti dopo riavvio del servizio

- Risolto il problema dei documenti vuoti/intermittenti dopo riavvio del servizio (clienti/fornitori): paginazione documenti a 500 righe, fallback protetti, fix cache `allOrdersCacheRef`, esposizione colonne owner (`cli_for_fatt`, `cli_for_dest`) nella query ordini SQL.
- Commit: `00745b7`, `df16416`.
- Dettaglio completo: [soluzione.md](../soluzione.md).

---

## Data: 21 Dicembre 2026

### Bonifica documentale

- README consolidato come guida operativa; `DEVELOPMENT_STATE.md` riscritto come stato tecnico corrente; documenti superati spostati in `docs/archive/`; proposta "TS-API Nexus" marcata come non approvata.
- Rimosse credenziali e host reali dai file tracciati; corretto `.env.example` (`SYNC_STORAGE_PROVIDER=sqlserver`, flag sync) e aggiornati i riferimenti non più validi.
- Le credenziali restano nella storia git: la rotazione delle credenziali esposte è a carico del titolare.

### Avvio in produzione e fix build

- Corretto l'errore TypeScript in `app/page.tsx` che bloccava `npm run build` (`targetedFilters` tipizzato come `Record<string, string>`).
- Build produzione completata con Node v24.22.3 / Next.js 15.5.14; avviso non bloccante: binario nativo `@next/swc-win32-x64-msvc` non caricabile su questo runtime (fallback WASM).
- Server di produzione avviato su porta 3000 (in ascolto su tutte le interfacce): verificato HTTP 200 da localhost, 10.0.0.55, 10.0.0.57 e 11.0.0.81.
- Cache SQL `TSApiLocalCache` raggiungibile ma vuota (0 righe in tutte le tabelle `cache_*`, nessun job di sync) e gestionale non raggiungibile in quel momento: sync baseline non eseguita.

### Sync completa di baseline (gestionale di nuovo raggiungibile)

- Verificata la raggiungibilità del gestionale su `192.168.178.74:9080` (via VPN) e su `miorouter.homeip.net:9080` (URL configurato in `.env.local`); API operativa con le credenziali configurate.
- Avviata sync completa manuale: job `sync_1797846963064`, `syncMode=full`, `scope.type=full`, `pageSize=100`, `maxPages=1000`. Esito `success`, 0 errori, durata ~99 minuti (10:56 → 11:35).
- Righe inserite: 78.271 totali — clienti 107, fornitori 523, articoli 5.224, ordini 11.291, righe ordine 61.126. Conteggi verificati via `/api/local/meta` e `/api/local/[resource]`, coerenti con lo snapshot di marzo 2026.
- `/api/sync/history` mostra il job; pagine simulate, Explorer e ricerca ora hanno dati.

### Nuova risorsa `progetti` e test di importazione

- Aggiunto il ramo `progetti` con la stessa logica delle altre risorse: tipo `SyncResource`, mapping entità `Progetto` in `app/api/_syncEngine.ts` e `lib/api.ts`, chiave di merge `codProg`, tabella `cache_progetti` in `app/api/_syncStoreSqlServer.ts` e `sql/sqlserver/001_init.sql`, filtri SQL, TTL on-demand 24h, endpoint `/api/local/progetti` (automatico via `[resource]`), campo in `/api/dati`, voce "Progetti" nell'Explorer (`app/page.tsx`, `lib/explorerTree.ts`) e nella pagina Sync (`app/sync/page.tsx`).
- Incrementale: il DTO `Progetto` non ha campi data, quindi per `progetti` la sync incrementale ripiega su full con messaggio esplicito; gli altri sync non cambiano.
- DDL applicato con autenticazione Windows amministrativa (`sqlcmd -E`, `sysadmin`): l'utente applicativo `tsapi_app` non ha il permesso `CREATE TABLE`. Tabella e 5 indici creati, riga `sync_resource_meta` per `progetti` inserita.
- Test: `npx tsc --noEmit` OK; `npm run build` OK; server di produzione riavviato con il nuovo bundle.
- Test di importazione: job `sync_resource_progetti_1797849962640` (`scope.type=resource`, `syncMode=full`) → `success`, **110 progetti** importati, 0 errori, nessun codice mancante; `cache_progetti` ha 110 righe con 110 codici distinti.
- Verifiche API: `/api/local/progetti` → count 110; filtro `descrprog=MARINCO` → 35; `codProg=312` → 1 (`312-17`); `codCliCg44=6` → 38; `codCliCg44=999999` → 0. `/api/local/meta` riporta `progetti.count=110`.
- Verifica UI (browser): voce di sidebar "Progetti" con badge 110, albero progetti caricato (es. `312-17 - SW250 MARINCO - M/V SPLENDOR`), ricerca "KARA" filtra correttamente.

### Import WBS (nodi) dentro il ramo progetti

- In `lib/api.ts` (`enrichRows`) aggiunto per `progetti` l'arricchimento dal dettaglio `GET /Progetto/{codProg}`: la `_op=search` restituisce `nodi: []`, quindi i **nodi WBS** (`NodoPDDTO`) vengono letti dal dettaglio e uniti alla riga progetto (concorrenza 8 richieste; errore dettaglio → `nodi: []`). Vale per sync manuale, on-demand e `/api/dati`.
- I nodi sono salvati integralmente nel `raw_json` di `cache_progetti` (nessuna modifica DDL): campi `codNodo`, `descr`, date previste/pianificate/effettive, costi, importo/importoval/impprevcalc, margine, durata, valuta, aliquota IVA, flag.
- In `lib/explorerTree.ts`: gruppo figlio etichettato **"Sottofasi (WBS)"** per l'array `nodi`, codifica nodo via `codNodo`, etichetta `codNodo - descr`, template dettaglio estesi con le voci WBS (date, costi, importo, margine, valuta, aliquota IVA).
- Test end-to-end: `npx tsc --noEmit` OK, `npm run build` OK, server produzione riavviato (PID 3212).
- Job `sync_resource_progetti_1797850426838` (`scope.type=resource`, `syncMode=full`): `success`, 110 progetti, 0 errori, ~6 s.
- Risultato: **1.243 nodi WBS** importati in **109 progetti** (es. `325-18` 15 nodi, `MARINCO-RICAMBI` 51 nodi); `TEST/00` senza nodi perché il dettaglio risponde 404 (gestito). Verificato via SQL (`raw_json`), via API (`/api/local/progetti` → `nodi` con tutti i campi) e in UI: `331-19 → Sottofasi (WBS) → COMMESSA` mostra "Costo effettivo 15" e "Costo ordinato 15". I dati sorgente hanno in gran parte date nulle e importi 0: i soli valori non nulli di costo sono i 3 nodi del progetto `331-19`.

### Valori economici WBS visibili in Explorer

- Richiesta utente: "non vedo i valori economici". I valori erano già importati ma visibili solo nel dettaglio del singolo nodo WBS; il progetto e le righe dell'albero non mostravano nulla.
- `lib/explorerTree.ts`: righe WBS con sublabel economica (`Importo`, `Costo eff.`, `Costo ord.`; più costo previsto/valore/importo previsto/margine se non zero) e `amount` a destra (es. `15,00 €`); nodo progetto e cartella "Sottofasi (WBS)" con totali aggregati (`MARINCO FZE · Costo eff. 45,00 € · Costo ord. 45,00 €`, `45,00 €`); dettaglio progetto con `Nodi WBS`, `WBS - Importo (totale)`, `WBS - Costo effettivo (totale)`, `WBS - Costo ordinato (totale)`, `WBS - Costo previsto calcolato/manuale (totale)`. Corretto anche `toText` per gli oggetti (`tipoPd` mostrava `[object Object]`).
- Build fallita con `EINVAL: invalid argument, readlink ...\.next\diagnostics\framework.json`: file `.next` diventato placeholder OneDrive; risolto fermando il server, rimuovendo `.next` e rifacendo `npm run build` (OK). Server riavviato (PID 11200).
- Verifica UI su progetto `331-19`: righe WBS `COMMESSA`, `PROG`, `PROGETTO` con "Costo eff. 15,00 € · Costo ord. 15,00 €" e `15,00 €`; progetto con "Costo eff. 45,00 € · Costo ord. 45,00 €" e dettaglio "WBS - COSTO EFFETTIVO (TOTALE) 45,00 €". Gli altri progetti hanno valori 0/null come restituiti dal gestionale.

### Vista WBS Excel-like con drilldown

- Su richiesta utente, creata la pagina dedicata [app/wbs/page.tsx](../app/wbs/page.tsx): `/wbs?codProg=<codice>` (es. `331-19`), raggiungibile dall'Explorer — selezionando un progetto o un nodo WBS del ramo `progetti` compaiono i link "Apri vista WBS (Excel)" in testata e "Apri vista WBS" nel pannello dettaglio (`app/page.tsx`).
- Griglia stile Excel: colonne WBS complete (Codice WBS, Descrizione, Descrizione estesa, Ditta, 6 date, 4 costi, 3 importi, Margine %, Durata, Valuta, Aliquota IVA, Flag) con pannello Colonne mostra/nascondi (codNodo sempre visibile e bloccato a sinistra), intestazione e riga TOTALE sticky, colonne ridimensionabili trascinando il bordo, ordinamento cliccando le intestazioni, filtro rapido, riga totale (somma dei nodi filtrati), KPI di progetto in testata.
- Drilldown: click su una riga → `DetailPanel` laterale con tutti i campi formattati e Raw JSON; messaggio di conferma export ("CSV generato: …").
- Export Excel/CSV: file `WBS_<codice>.csv` con separatore `;`, decimali con virgola, BOM UTF-8, sole colonne visibili, righe filtrate/ordinate e riga TOTALE.
- API: aggiunto in `_syncStoreSqlServer.ts` il filtro esatto `codProgExact` (`cod_prog = @param`) usato dalla pagina.
- Test: `npx tsc --noEmit` OK, `npm run build` OK (nuova route `/wbs`), server produzione riavviato (PID 2104).
- Verifica browser su `/wbs?codProg=331-19`: 15 righe, totali 45,00 € (costo effettivo/ordinato), ordinamento Descrizione asc/desc, filtro "COMMESSA" → "1 di 15 nodi", hide colonna "Descrizione estesa", click riga → dettaglio `COMMESSA` con 15,00 €; export → file in Downloads `WBS_331-19.csv` (419 byte, 1 riga filtrata) e `WBS_331-19 (1).csv` (1510 byte, 15 righe, 21 colonne, totale 45,00 €) verificati e poi rimossi; link "Apri vista WBS (Excel)" dall'Explorer porta a `/wbs?codProg=331-19`.

### Analisi DB Alyante BEPWATER — versamento ore per progetto

- Su richiesta utente, analizzato **in sola lettura** il database `BEPWATER` su `SRV-APP01\SRVDB` (`192.168.178.74:1433`, SQL Server 2019 CU27, compatibilità 100): 2.893 tabelle.
- Trovata la struttura del **versamento tempi** di Alyante: `PD44_VERSORE` (81 colonne, PK `(PD44_DITTA_CG18, PD44_PRGMVORE_PD31)` con identity, 15 FK, nessun trigger) con progetto (`PD44_CODPROG_PD14` → `PD68_PROGETTI.PD68_CODPROG`), nodo WBS (`PD44_CODNODO_PD0C` → `PD0C_NODO`), attività (`PD44_CODATTIVITA_PD0D` → `PD0D_ATTIVITA`), dipendente (`PD44_CODDIP_PD06` → `PD06_DIPENDENTI`), ore/min/sec ordinarie e straordinarie, costo orario (`PD44_COSTODQR`), importo (`PD44_IMPDQR`), data (`PD44_DATAREG`), attrezzatura/macchina.
- Configurazione maschera: `PD4A_PRVERSMODELLI` (modello 1 "PER DIPENDENTE"), `PD4B_PRVERSFIELD` (16 campi), `PD4C_PRVERSLAYOUT` (obbligatori Progetto, Attività, Nodo, Dipendente), `PD4D_PRVERSPERM`.
- Stored procedure: `SPVC_TEST_VERSAMENTI` (validazione con codici errore 10000–10420), `SPVC_UPD_VERSAMENTI` (INSERT in `PD44_VERSORE` + `VC6A_LNKTAB`), `SPVC_REG_TESDELVERSORE` (cancellazione controllata); viste `VPDS_RISORSEATT`/`VPDS_RISORSEATT_PRCONS` (previsto+consuntivo ore per attività) e `QLK_VISTAORECONSUNTIVEODL`.
- Dati attuali: **6 righe di test** in `PD44_VERSORE` (progetto `TEST/00`, nodo `N1`, attività `A1`, dipendente `999` "LILLI ALESSANDRO TEST", 8 h dal 31/07 al 05/08/2023, costo 10 €/h, importo 80 €). Anagrafiche: `PD68_PROGETTI` 113, `PD0C_NODO` 1.251, `PD0D_ATTIVITA` 264 (67 progetti; `PD0D_FABBORE` e `PD0D_COSTOORARIO` tutti NULL), `PD06_DIPENDENTI` 7 (2 di test), `PD04_QUALIFICHE` 4, `PD05_COSTIRIF` 4 (costo orario per qualifica), `PD66_ATTIVITAGEN` 5 (AG1–AG4 orari + ING), `PD09_ORETURNI` 1 (8 h/giorno); **vuote**: `PD10_SQUADRA`, `PD07_REPARTO`, `PD08_MACCHINA`, `VC02_ARTICOLIEPU`, `VVC25_ATTREZZATURE`, `PD0S_RISORSEATT`.
- Redatta la strategia in [docs/STRATEGIA_ORE_PROGETTI.md](STRATEGIA_ORE_PROGETTI.md): login SQL dedicato con permessi minimi, lettura ore da PD44 (join con PD68/PD0C/PD0D/PD06), nuova maschera `/wbs/ore` con validazione via `SPVC_TEST_VERSAMENTI` e inserimento via `SPVC_UPD_VERSAMENTI`, costo orario da `PD05_COSTIRIF` tramite qualifica, controlli/transazione/audit, test su copia del DB prima della produzione. Nessuna scrittura effettuata sul DB gestionale.
### Implementazione versamento ore (DB BEPWATER)

- Su indicazione utente (ambiente di test): versamento per **commessa/progetto → dipendente**, costo predefinito **10 €/h** per dipendente, **causali e conti contabili popolati**, tutti gli utenti possono caricare e valorizzare.
- Aggiunti: `lib/bepWater.ts` (pool `mssql` verso `192.168.178.74` DB `BEPWATER` via `GESTIONALE_DB_*` in `.env.local`; letture dipendenti/nodi/attività/versamenti; `createVersamento` con `SPVC_TEST_VERSAMENTI` + `SPVC_UPD_VERSAMENTI` in transazione; update note/commessa); `app/api/wbs/ore/route.ts` (GET per `codProg`: dipendenti, nodi, attività, versamenti, totali; POST); `app/wbs/ore/page.tsx` (maschera: selettore progetto/commessa, dipendente, nodo WBS, attività di progetto o generica, data, ore decimali, costo €/h con default 10, commessa opzionale, note; KPI, riepilogo per dipendente, tabella versamenti); `app/wbs/page.tsx` (colonne **Ore uomo** e **Costo ore** per nodo e totali, pulsante/link "Carica ore"); `app/page.tsx` (link "Carica ore" nel dettaglio Explorer); `.env.example` (`GESTIONALE_DB_*` segnaposto).
- Contabilità popolata automaticamente: valuta `EURO`, unità tempo `2` (ore), `INDTIPOVERS=2`, causale `COST`, PDC `80`, conto origine `7200050000` (Salari e stipendi), conto destinazione `7200300000` (Altri costi del personale), stessi codici per VDS. Scelta necessaria perché in BEPWATER le tabelle di proposta automatica conti (`CI29`, `CI11`, `CI30`, `CI31`) sono vuote.
- Test: `npx tsc --noEmit` e `npm run build` OK; server riavviato (PID 14600). POST #37 (2 h, `COMMESSA`, `INGEGNERIA`, dip. `001`, 10 €/h → 20 €); POST da form UI #38 (1 h, `PROGETTO`, `INGEGNERIA` → 10 €). Verificati su `PD44_VERSORE`: causale `COST`, conti `7200050000` → `7200300000`, PDC/VDS 80, UM 2, `INDTIPOVERS=2`, nota salvata; riga `VC6A_LNKTAB` per id 37 creata. GET `/api/wbs/ore?codProg=331-19`: 2 versamenti, 3 h, 30 €; per nodo: `COMMESSA` 2 h/20 €, `PROGETTO` 1 h/10 €. Vista `/wbs` aggiornata con colonne economiche/ore. Prova con nodo inesistente → HTTP 400 e nessun inserimento.
### Versamento ore — correzione aggancio WBS (consuntivo gestionale)

- Segnalazione utente: le ore caricate non si vedevano nel gestionale. Analisi: i versamenti #37 (nodo `COMMESSA`) e #38 (nodo `PROGETTO`) avevano entrambi attività `INGEGNERIA`, ma nel piano WBS del progetto 331-19 (`PD0G_DISBAPROG`/`PD0H_LEGDISBAPROG`, `PD0H_INDTIPORIGA=1`) `INGEGNERIA` è collegata al nodo `PROG` (attività per nodo: `PROG` → ACQUISTI/INGEGNERIA/SUPERV_COSTRUZ; `PV_INT` → SUPERV_AVVIAM). La procedura `SPPD_GANTTWBSDATA` aggancia i versamenti solo con `PD44_CODNODO_PD0C = nodo` e `PD44_CODATTIVITA_PD0D = attività` dei legami: coppie diverse restano in PD44 (e in `VPDS_RISORSEATT`) ma non entrano nei consuntivi WBS.
- Correzioni: `lib/bepWater.ts` — nuova `listWbsStructure` (nodi da PD0G + attività collegate per nodo da PD0H; fallback ai nodi PD0C per i 5 progetti senza PD0G) e `isWbsPairValid` (ammette attività generiche PD66 o progetti senza struttura); `createVersamento` rifiuta le coppie non valide con HTTP 400; `GET /api/wbs/ore` restituisce `wbsLinked` e `attivitaPerNodo`; `app/wbs/ore/page.tsx` — il select Nodo propone i 6 nodi del piano WBS e il select Attività mostra solo quelle del nodo scelto (niente più attività generiche AG1–AG4/ING nel form).
- Dati di test: rimossi i versamenti 37/38 e le righe `VC6A_LNKTAB`; reinseriti con nodo `PROG`/attività `INGEGNERIA`: ID 44 (2 h, 20 €) e 45 (1 h, 10 €), dip. 001, costo 10 €/h, note. Verifica query sui legami WBS: 2 righe, 3 ore (prima 0). `GET /api/wbs/ore?codProg=331-19`: `perNodo` PROG 3 h/30 €; vista WBS riga `PROG` Ore uomo 3 / Costo ore 30,00 €; coppia non valida `PROGETTO`+`INGEGNERIA` → HTTP 400.
- Build/tsc OK; server riavviato. Resta da confermare lato applicativo Alyante dove l'utente guarda (finestra Versamento ore / consuntivo WBS-Gantt) e con quali filtri (periodo, progetto).
### Versamento ore — causa "Interrogazione versamento tempi" vuota: date salvate in UTC

- Screenshot utente della finestra **Interrogazione versamento tempi** con filtro `Data registrazione vers. = 21/12/2026 - 21/12/2026` → "Nessun dato selezionato". Verificato in DB: i versamenti #44/#45 avevano `PD44_DATAREG = 2026-12-20 23:00:00` (non 21/12), perché node-mssql/tedious converte in UTC i `Date` JavaScript (`new Date('2026-12-21T00:00:00')` locale = 20/12 23:00Z). La query per il 21/12/2026 restituiva 0 righe.
- Fix: in `lib/bepWater.ts` opzione driver `options.useUTC = false` (`PD44_DATAREG` è data locale pura); aggiornati #44/#45 a `2026-12-21 00:00:00`. Test: POST #46 con data 21/12/2026 → in DB `PD44_DATAREG = 2026-12-21 00:00:00` (poi rimossi #46 e relativa riga `VC6A_LNKTAB`); query "Interrogazione" per il 21/12/2026 → 2 righe, 3 ore.
- Build/tsc OK, server riavviato (PID 15912). Aggiornati README/DEVELOPMENT_STATE/strategia.
### Ore visibili anche nell'Explorer dell'app (e form 312-17 sbloccato)

- Segnalazione utente: ore visibili nel gestionale ma non "nel progetto dell'app" (es. progetto 312-17 — SW250 MARINCO - M/V SPLENDOR). Verificato: la vista `/wbs?codProg=312-17` mostra già il nodo PROGETTO con Ore uomo 2 / Costo ore 20,00 €; l'Explorer (albero Progetti e pannello dettaglio) non mostrava le ore.
- Aggiunto `getOreSummary` in `lib/bepWater.ts` + `GET /api/wbs/ore/summary` (ore/importo per progetto e per progetto+nodo). In `app/page.tsx`: stato `oreSummary` caricato quando si apre Progetti, `enrichProjectRowWithOre` arricchisce le righe progetto e i `nodi` con `oreUomo`/`costoOre` prima di `buildExplorerTree`. In `lib/explorerTree.ts`: ore in `summarizeEconomics` e `summarizeWbsEconomics` (sottoetichetta "Ore uomo X h · Costo ore …"), in `buildNodeDetails` campi Ore uomo / Costo ore e "WBS - Ore uomo (totale)"/"WBS - Costo ore (totale)", totali ore sul gruppo "Sottofasi (WBS)".
- Verifica browser Explorer: 312-17 → "MARINCO FZE · Ore uomo 2 h · Costo ore 20,00 €"; 331-19 → "… Ore uomo 3 h · Costo ore 30,00 €"; altri progetti con ore (333-19 7 h, 336-20 1 h, 339-21 2 h, 362-22 3 h). Dettaglio 312-17: ORE UOMO 2 h, COSTO ORE 20,00 €, WBS - ORE UOMO (TOTALE) 2 h, WBS - COSTO ORE (TOTALE) 20,00 €.
- Form: per i progetti **senza** struttura WBS (PD0G/PD0H) come 312-17 (wbsLinked=false, solo nodo PROGETTO) ora sono di nuovo proposte le attività generiche PD66 (AG1 AG2 AG3 AG4 ING) e le eventuali attività di progetto; per i progetti con struttura WBS restano solo i nodi con attività collegate e le attività del nodo.
- Riallineate di +1 ora le date dei versamenti caricati dal portale prima del fix UTC (26-...: ID 39,40,41,42,43 → 21/12/2026; #41 333-19 → 16/12/2026). Totale PD44: 14 righe (incl. 6 test storici TEST/00).
- Build/tsc OK; server riavviato.
### Console progetto — le ore entrano nel Costo effettivo (verifica)

- Dopo aver eseguito **Calcolo costi** nel gestionale, con i versamenti #44/#45 (331-19, nodo `PROG`, attività `INGEGNERIA`, 3 h, 10 €/h): verificato `PD0D_ATTIVITA.INGEGNERIA.PD0D_COSTOEFFETTIVO = 30` (prima 0); `PD0C_NODO` `PROG`, `COMMESSA` e `PROGETTO` `PD0C_COSTOEFFETTIVO` da 15 a **45** (`COSTOORDINATO` restano 15). Quindi la Console progetto (Situazione → Costi/ricavi) **mostra** il costo delle ore nel Costo effettivo: la precedente affermazione che la console non leggesse i versamenti era errata (gli indicatori documentali `PD0Q` non citano `PD44`, ma il calcolo costi sì).
- Precondizione: le ore devono stare su una coppia nodo/attività **del piano WBS** (`PD0G`/`PD0H`) e va eseguito "Calcolo costi". Per **312-17** la WBS è vuota (`PD0G`/`PD0H`/`PD0D` assenti; solo nodo `PROGETTO`) e le ore sono su attività generica `AG1`: nessun costo attribuito alla WBS (la console ricostruisce l'albero dal versamento ma il Costo effettivo non si popola).
### Nodo WBS "Ore di lavoro" su tutti i progetti (BEPWATER)

- Su richiesta utente ("in tutti i progetti del Database crea un nodo chiamato Ore di lavoro. A questo agganceremo i versamenti tempi"): creata in transazione, per tutti i **113 progetti** di `PD68_PROGETTI` (110 ditta 1 + 3 ditta 2), la struttura:
  - `PD0C_NODO`: nodo `ORE_LAVORO`, `PD0C_DESCR='Ore di lavoro'` (valuta/aliquota/stato 'N_APERTO' copiati da un nodo del progetto; costi/date a 0/null; GUID nuovo).
  - `PD0D_ATTIVITA`: attività `ORE_LAVORO` "Ore di lavoro" (valuta EURO, IVA 22, costi 0).
  - `PD0G_DISBAPROG`: nodo di piano `ORE_LAVORO` (nuovo nodo radice, identity).
  - `PD0H_LEGDISBAPROG`: legame nodo→attività (`PD0H_INDTIPORIGA=1`, `PD0H_SEQCOMP=10`, `PD0H_QUANTITA=1`, `PD0H_TIPLEG=0`, `PD0H_FLAGQTAFISSA=0`, `PD0H_INDTRACLEG=0`, `PD0H_DTULTMOD=GETDATE()`). Il trigger `TRG_WM_PD0C_UPD_INS` ha inserito le righe `WM99_DRIVERSYNC` previste.
  - Verifica: 113 nodi / 113 attività / 113 righe PD0G / 113 legami PD0H; `GET /api/wbs/ore?codProg=331-19` → nodi con attività `ORE_LAVORO`, `PROG`, `PV_INT`; prima `312-17` non aveva PD0G e ora ha `ORE_LAVORO` → `ORE_LAVORO`.
- Sync locale progetti (job `sync_resource_progetti_1797862412406`, 110 progetti, success): nodo in cache in 109 progetti su 110 (TEST/00 non ha nodi dall'API Progetto).
- Maschera `/wbs/ore`: nodo predefinito = `ORE_LAVORO`; nuova build, server PID 7104.
- Nota: i 7 versamenti esistenti su coppie nodo/attività non valide (ID 39,40,41,42,43,48,49: 312-17 15 h, 339-21 2 h, 333-19 7 h, 362-22 3 h) restano come sono; vanno spostati su `ORE_LAVORO`/`ORE_LAVORO` per essere attribuiti nel Costo effettivo (non eseguito senza conferma).
### Aggancio dei versamenti esistenti al nodo ORE_LAVORO

- Su segnalazione utente (Console 312-17 mostrava ancora PROGETTO → AG1 con 150,00 € = 15 h × 10 €; le ore erano su una coppia non valida e il nodo ORE_LAVORO non compariva): spostati su `ORE_LAVORO`/`ORE_LAVORO` i 7 versamenti fuori piano (ID 39, 40, 41, 42, 43, 48, 49) con UPDATE su `PD44_CODNODO_PD0C` e `PD44_CODATTIVITA_PD0D`.
- Verifica API dopo lo spostamento: 312-17 → ORE_LAVORO 15 h / 150 €; 333-19 → 7 h / 70 €; 339-21 → 2 h / 20 €; 362-22 → 3 h / 30 €; restano su PROG 331-19 (3 h / 30 €) e 336-20 (1 h / 10 €). Nessun versamento resta su coppie fuori piano.
- La Console progetto va ricalcolata con "Calcolo costi": dopo il ricalcolo la WBS da doc mostrerà il nodo Ore di lavoro con il relativo costo (i 150,00 € di 312-17 non sono più su AG1).
### Tutti i versamenti caricati spostati su ORE_LAVORO

- Su segnalazione utente (confronto tra la maschera, che ora propone ORE_LAVORO, e la Console di 331-19 che mostra ancora 30,00 € su PROG/INGEGNERIA): spostati su `ORE_LAVORO`/`ORE_LAVORO` anche i versamenti prima lasciati su coppie valide (ID 44, 45, 47).
- Esito: tutti i 10 versamenti caricati (31 h, 310 €) sono su `ORE_LAVORO`/`ORE_LAVORO`: 312-17 15 h/150 €, 333-19 7 h/70 €, 331-19 3 h/30 €, 362-22 3 h/30 €, 339-21 2 h/20 €, 336-20 1 h/10 € (verificato con `GET /api/wbs/ore` per progetto: perNodo = ORE_LAVORO).
- Dopo lo spostamento i campi PD0C/PD0D restano quelli dell'ultimo calcolo (es. 331-19: PROG.COSTOEFFETTIVO=45, ORE_LAVORO=0): serve rilanciare "Calcolo costi" nella Console per il progetto; con 312-17 il ricalcolo aveva già portato `PD0D_ATTIVITA.ORE_LAVORO.COSTOEFFETTIVO` e `PD0C_NODO.ORE_LAVORO.COSTOEFFETTIVO` a 150 e azzerato PROGETTO.
### Tentativo: stessi dati della Console progetto nella vista WBS — esito

- Richiesta utente: mostrare in /wbs gli stessi dati della Console (Situazione → Costi/ricavi: Costo prev. calcolato/ordinato/effettivo, Ricavo prev. calcolato/ordinato/effettivo). "Se non riesci torniamo indietro".
- Analisi: i valori della Console (es. 331-19: 278.528,85 / 278.816,41 / 486.412,02) non sono in PD0C_NODO/PD0D_ATTIVITA né nelle tabelle PDC* (vuote). Il piano di cache SQL (sys.dm_exec_query_stats) mostra che la Console li calcola in sessioni client con tabelle temporanee (#Temp_PD0O, #Temp_StrutturaProg, #Temp_Riferimenti, #Temp_CR, #_TEMP_COSTIRICAVI…) e procedure SPPD_GENRIFPROGEMENSILI / SPPD_ESPLOPROG / SPPD_GANTTWBSDATA / SPPD_COSTINODO ecc.: valori del "Calcolo costi" non persistiti.
- Replicare il motore lato nostro richiederebbe ricostruire centinaia di statement ad-hoc del client → non affidabile; nessuna modifica all'app per questo tentativo. La vista /wbs resta com'era (campi nodo PD0C).
- Possibili alternative: esportare/stampare la Situazione dalla Console; chiedere a TeamSystem la query/procedura del report.