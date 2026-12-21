# Strategia — ore uomo per progetto (WBS) su Alyante BEPWATER

- **Data analisi:** 2026-12-21, in **sola lettura** (nessuna scrittura sul gestionale)
- **Server SQL:** `SRV-APP01\SRVDB` — `192.168.178.74:1433` — SQL Server 2019 CU27 (15.0.4375.4), compatibilità DB `100`
- **Database:** `BEPWATER` (~1,4 GB, 2.893 tabelle)
- **Accesso usato per l'analisi:** login `sa` solo per SELECT/metadati (da sostituire con un login dedicato in produzione)

## 1) Esito in breve

Il database **contiene già il modello "versamento tempi" di Alyante**:

- tabella dei versamenti: **`PD44_VERSORE`** (81 colonne) con progetto, nodo WBS, attività, dipendente, date,
  ore ordinarie/straordinarie, costo orario, importo, macchina/attrezzatura, note;
- **configurazione della maschera** di versamento: `PD4A_PRVERSMODELLI`, `PD4B_PRVERSFIELD`,
  `PD4C_PRVERSLAYOUT`, `PD4D_PRVERSPERM` (modello attivo: **"PER DIPENDENTE"**);
- **stored procedure** di validazione e inserimento: `SPVC_TEST_VERSAMENTI`, `SPVC_UPD_VERSAMENTI`
  (e procedure collegate per eliminazione/contabilizzazione);
- viste di riepilogo ore: `VPDS_RISORSEATT`, `VPDS_RISORSEATT_PRCONS`, `QLK_VISTAORECONSUNTIVEODL`.

Il Web API di Alyante **non espone** questa funzione (verificato: 386 path, nessuna entità timesheet/ore).

**Stato dei dati:** in `PD44_VERSORE` ci sono **solo 6 righe di test** (progetto `TEST/00`, nodo `N1`,
attività `A1`, dipendente `999` = "LILLI ALESSANDRO TEST", 8 h al giorno dal 31/07 al 05/08/2023, costo
orario 10 €, importo 80 €). Il modulo è quindi di fatto **non usato in produzione**; anche buona parte
delle anagrafiche collegate è vuota (reparti, squadre, macchine, attrezzature, risorse pianificate).

Ne consegue: costruire una **maschera di caricamento ore** nel portale è possibile e sensato, purché
scriva sulle stesse strutture con le regole di Alyante, validando prima su una copia del DB.

## 2) Modello dati trovato

### 2.1 `PD44_VERSORE` — versamenti ore (tabella di riferimento)

Chiave primaria `(PD44_DITTA_CG18, PD44_PRGMVORE_PD31)` — `PD44_PRGMVORE_PD31` è **IDENTITY**.
Nessun trigger sulla tabella; 15 FK tra cui `PD06_DIPENDENTI`, `PD0C_NODO`, `PD12_FASILAVORO`,
`PD08_MACCHINA`, `PD10_SQUADRA`, `VC02_ARTICOLIEPU`, `CI03_CAUSALI`.

Colonne principali (nome DB → significato):

| Colonne | Significato |
|---|---|
| `PD44_DITTA_CG18` | ditta (1) |
| `PD44_DATAREG` | data del versamento (giorno) |
| `PD44_DATAINS` | timestamp di inserimento (default `TMS_GETDATE()`) |
| `PD44_CODPROG_PD14` | **codice progetto** (CHAR 25, riferisce `PD68_PROGETTI.PD68_CODPROG` nonostante il nome "PD14") |
| `PD44_CODNODO_PD0C` | **codice nodo WBS** (`PD0C_NODO`) |
| `PD44_CODATTIVITA_PD0D` | **codice attività** del progetto (`PD0D_ATTIVITA`) |
| `PD44_CODDIP_PD06` | **dipendente** (`PD06_DIPENDENTI`, CHAR 5) |
| `PD44_CODFORNREP` | reparto |
| `PD44_CODSQUADRA_PD10` | squadra |
| `PD44_MACCHINA_PD08` | macchina |
| `PD44_IDEPU_VC02`, `PD44_CODICE_VC27` | **attrezzatura/risorsa** (anagrafica `VC02_ARTICOLIEPU` / listino) |
| `PD44_OREORD`, `PD44_MINORD`, `PD44_SECORD` | durata **ordinaria** (ore/min/sec) |
| `PD44_ORESTRAORD`, `PD44_MINSTRAORD`, `PD44_SECSTRAORD` | durata **straordinaria** |
| `PD44_OREINI` … `PD44_SECFIN` | orario di inizio/fine (facoltativi) |
| `PD44_VALUTADQR`, `PD44_UMTEMPODQR`, `PD44_INDTIPOCOSDQR`, `PD44_COSTODQR`, `PD44_IMPDQR` | valuta, unità di tempo (**2 = ore**), tipo costo, costo orario, importo |
| `PD44_INDLAVORAZ`, `PD44_INDORA`, `PD44_INDTIPOVERS` | indicatori di stato/tipo versamento (nei dati test: 0, 0, 2) |
| `PD44_CODICE_CI03`, `PD44_PDC_*`, `PD44_CONTOORIG_*`, `PD44_CONTODEST_*`, `PD44_VDS*` | causale e conti di contropartita per la contabilità |
| `PD44_NOTE`, `PD44_QTALAV`, `PD44_NUMREGCOIN_CO99`, `PD44_PROGAVANZ_DO57` | note, quantità, collegamenti a movimenti contabili/avanzamenti |
| `PD44_CODCOMM`, `PD44_CODSCOM`, `PD44_SOTPROG_PD14` | commessa / sotto-commessa / sottoprogetto |
| `PD44_IDEPU_VC02`, `PD44_CODICE_VC27` | (ripetuti) attrezzatura e voce listino |
| `PD44_TIPOCF_CG44`, `PD44_CLIFOR_CG44`, `PD44_UMSIGLA_CG0C` | fornitore e UM (per versamenti di terzi) |

Vista `VPDS_RISORSEATT` (usata per il consuntivo ore per attività): legge `PD44_VERSORE` e calcola
`HH_CONS_QUAL = ISNULL(PD44_OREORD,0) + ISNULL(PD44_ORESTRAORD,0)` (idem minuti/secondi).
La vista scarta le righe con `PD44_CODATTIVITA_PD0D IS NULL`.

### 2.2 Anagrafiche collegate

| Tabella | Righe | Note |
|---|---:|---|
| `PD68_PROGETTI` | 113 | `PD68_CODPROG` CHAR(25), `PD68_DESCRPROG`, `PD68_CODCLI_CG44`, `PD68_RAGSOC_CG16`, `PD68_LOCALIZZA` (1 solo progetto "localizzato", 112 no) |
| `PD0C_NODO` | 1.251 | WBS: `PD0C_CODPROG_PD68` + `PD0C_CODNODO` + `PD0C_DESCR`; costi/date come da API |
| `PD0D_ATTIVITA` | 264 | attività di progetto: `PD0D_CODPROG_PD68`, `PD0D_CODATTIVITA`, `PD0D_DESCR`, `PD0D_FABBORE`, `PD0D_COSTOORARIO`, `PD0D_CODQUAL_PD04`… — presente su 67 progetti; **`PD0D_FABBORE` e `PD0D_COSTOORARIO` sono tutti NULL** |
| `PD66_ATTIVITAGEN` | 5 | attività generiche: `AG1` ORARIO ORDINARIO, `AG2` ORARIO STRAORDINARIO, `AG3` ORARIO FESTIVO, `AG4` STRAORDINARIO FESTIVO, `ING` Ingegneria |
| `PD06_DIPENDENTI` | 7 | `PD06_CODDIP` CHAR(5) + nome/cognome + `PD06_CODQUAL_PD04` (qualifica) + `PD06_CODREP_PD07`, `PD06_CODCOST_PD05`, `PD06_VALENZA`, `PD06_INDDISMESS`. Sono presenti anche dipendenti di test (`CODDIP` vuoto "TEST LUDOVICA", `999` "LILLI ALESSANDRO TEST") |
| `PD04_QUALIFICHE` | 4 | `1` OPERAIO SPECIALIZZATO → cost `OS`, `2` INGEGNERE → `IN`, `3` CAPO PROGETTO → `CP`, `999` TEST → `1` |
| `PD05_COSTIRIF` | 4 | costo orario per qualifica: `PD05_CODCOST`, `PD05_INDUMTEMPO` (2=ore), `PD05_COSTO1..4` (nei test: OS 15/10/15/10, IN 27,18/16,70/27,18/16,70, CP 62,65; TEST 1 = 10) |
| `PD09_ORETURNI` | 1 | turno aziendale: 8 ore/giorno |
| `PD10_SQUADRA`, `PD07_REPARTO`, `PD08_MACCHINA`, `VC02_ARTICOLIEPU`, `VVC25_ATTREZZATURE` | 0 | squadre, reparti, macchine, attrezzature: **vuote** |
| `PD0S_RISORSEATT` | 0 | piano risorse per attività (fabbisogno ore per qualifica/dipendente); vista `VPDS_RISORSEATT` = previsto + consuntivo |
| `PD0H_LEGDISBAPROG` | 1.753 | legami disponibilità progetto (nodo/attività/quantità/costi) — pianificazione WBS |
| `PD70_RIGSOTPROG` | 121 | righe sottoprogetti (nodo/attività/quantità) |
| `PD25_COMMESSA` | 0 | commesse (vuoto) |

### 2.3 Configurazione della maschera Alyante (versamento)

- `PD4A_PRVERSMODELLI` — 1 modello: **`1 = "PER DIPENDENTE"`** (`TIPOVERSAMENTO=0`, `TIPOINPUT=0`,
  formato tempo `hh:mm:ss`, `INCLUDISABDOM=1`, `FORZADIP=1`, `FILTRONODOATT=1`, `NASCONDIDETT=1`).
- `PD4B_PRVERSFIELD` — 16 campi mappati: Progetto (`PD44_CODPROG_PD14`), S/Progetto, Commessa,
  S/Commessa, Attività (`PD44_CODATTIVITA_PD0D`), Nodo (`PD44_CODNODO_PD0C`), Dipendente
  (`PD44_CODDIP_PD06`), Reparto, Macchina, Fornitore, Articolo, Variante, UM, cod. costo fornitore,
  Attrezzatura, Listino attrezzature.
- `PD4C_PRVERSLAYOUT` — righe visibili e **obbligatorie**: Progetto (ord. 2), Attività (ord. 3),
  Nodo (ord. 2), Dipendente (ord. 2). Gli altri campi non sono esposti nel modello.
- `PD4D_PRVERSPERM` — 3 permessi (FW06/FW07 5, 6).

### 2.4 Stored procedure collegate

| Procedura | Ruolo |
|---|---|
| `SPVC_TEST_VERSAMENTI` | **validazione** di un versamento. Parametri: `@TypeOPER` (0 = versamento tempi, 1 = periodi progetti), `@Ditta`, `@DtReg`, `@CodProgetto`, `@CodNodo`, `@CodAttivita`, `@CodAttGenerica`, `@Dipendente`, `@Attrezzatura`, `@Ore1..4`, `@DtStart/@DtEnd`. Ritorna `@ERR` = 0 se valido (10000 ditta, 10100 progetto, 10110 nodo, 10120 attività, 10130 dipendente/attrezzatura, 10140 data, 10200 progetto inesistente, 10210 nodo inesistente, 10220 attività inesistente, 10222 attività generica inesistente, 10410 dipendente inesistente, 10420 attrezzatura inesistente, …) |
| `SPVC_UPD_VERSAMENTI` | **inserimento** del versamento: `INSERT INTO PD44_VERSORE` con i parametri passati (ditta, data, dipendente, ore/min/sec, progetto, valuta, UM tempo, tipo costo, costo, importo, attività, causale, conti, tipo versamento, nodo, attrezzatura/lista) + `INSERT INTO VC6A_LNKTAB (TFUNZ=1, TREG=1, PRGMVORE_PD44, DATAINS)` per il collegamento contabile. Ritorna l'identità con `@@IDENTITY` solo internamente. Non esegue la validazione (va chiamata prima `SPVC_TEST_VERSAMENTI`) |
| `SPVC_REG_TESDELVERSORE` | cancellazione controllata dei versamenti/registrazioni collegate (usa `VC6A_LNKTAB`, `SPCI_MOV_IS_CONSOLIDATO`, `SPCI_PS_MOV_ELIMINA`) |
| `SPCI_PROPOSTA_REG_VOR`, `SPCI_PROPOSTA_ELAB_VOR`, `SPCI_PROPCONTI_*VERS*`, `SPCI_ELABCOSTI`, `SPPD_CONSCOSTI_REC`, `SPPD_CONSCOSTI_RIF`, `SPPD_GANTTWBSDATA`, `SPPD_GANTTWBSRISORSE`, `SPPV_ANALISIWIP_REC` … | elaborazioni collegate: contabilizzazione/costo e viste di consuntivo WBS/Gantt. **Da non richiamare a caso**: capire quali servono, se sono batch pianificate da Alyante |
| viste `VPDS_RISORSEATT`, `VPDS_RISORSEATT_PRCONS` | previsto (PD0S) + consuntivo (PD44) ore per progetto/attività/qualifica/dipendente |
| vista `QLK_VISTAORECONSUNTIVEODL` | ore consuntive per ordini di lavorazione (fasi ODL, non progetti) |

## 3) Strategia proposta

### Fase 0 — sicurezza e ambiente di prova
1. **Backup completo di BEPWATER** (o copia su istanza di test) prima di qualunque scrittura; le prove di inserimento vanno fatte sulla copia, non sulla produzione.
2. **Non usare `sa`** dal portale: creare un login SQL dedicato `tsapi_portal` (solo da VPN/rete interna) con permessi minimi:
   - `SELECT` su `PD68_PROGETTI`, `PD0C_NODO`, `PD0D_ATTIVITA`, `PD06_DIPENDENTI`, `PD04_QUALIFICHE`, `PD05_COSTIRIF`, `PD66_ATTIVITAGEN`, `PD09_ORETURNI`, `CG44_CLIFOR`, `CG16_ANAGGEN`, `PD44_VERSORE` (+ eventuali anagrafiche per attrezzature);
   - `EXECUTE` su `SPVC_TEST_VERSAMENTI` e `SPVC_UPD_VERSAMENTI` (la SP fa INSERT su `PD44_VERSORE` e `VC6A_LNKTAB`; serve quindi anche INSERT su queste due o `ALTER`/`IMPERSONATE` secondo come si concede EXECUTE con ownership chaining);
   - nessun accesso a tabelle contabili o di altro modulo.
3. Password e connection string in `.env.local` (non in git), separata da quella del DB cache locale `TSApiLocalCache`.
4. Chiedere conferma ad Alyante/TeamSystem se la SP `SPVC_UPD_VERSAMENTI` è il punto d'ingresso ufficiale del versamento ore e se sono previste procedure successive (contabilizzazione/costo). In assenza di conferma: usare solo su ambiente di test.

### Fase 1 — lettura delle ore (recupero dati)
- Query di base: aggregazione per progetto/nodo/attività/dipendente da `PD44_VERSORE`:
  - ore = `SUM(ISNULL(PD44_OREORD,0)+ISNULL(PD44_ORESTRAORD,0))` (più minuti/secondi);
  - join: `PD44_CODPROG_PD14 = PD68_CODPROG` (confronti su CHAR con spazi → `RTRIM`), `PD44_CODNODO_PD0C = PD0C_CODNODO`, `PD44_CODATTIVITA_PD0D = PD0D_CODATTIVITA`, `PD44_CODDIP_PD06 = PD06_CODDIP`;
  - oppure usare la vista `VPDS_RISORSEATT` (attivare `WHERE NOT PD44_CODATTIVITA_PD0D IS NULL`).
- Nel portale: mostrare ore uomo consuntivate per nodo WBS (nuove colonne nella griglia `/wbs` e nel dettaglio): es. "Ore uomo", "Ore uomo straord.", "Ultimo versamento"; totale per progetto e drill-down per dipendente/giorno.
- Strategia di lettura: dato il volume minimo (6 righe oggi), la lettura diretta da BEPWATER è semplice; in alternativa sync periodica in una tabella locale (`cache_ore`/`cache_versamenti`) per non dipendere dalla VPN durante la navigazione. Consigliato: prima lettura diretta, poi eventuale cache se i volumi crescono.

### Fase 2 — maschera di caricamento ore (scrittura)
Nuova pagina dedicata, es. `/wbs/ore?codProg=<codice>` (pulsante "Carica ore" dalla vista WBS), con:
- **Progetto** (precompilato, non modificabile dalla vista WBS) — `PD68_CODPROG`;
- **Nodo WBS** — select dai nodi del progetto (`PD0C_NODO` filtrato per progetto; includere il nodo radice "PROGETTO" e gli altri);
- **Attività** — select da `PD0D_ATTIVITA` del progetto (es. `INGEGNERIA`, `SUPERV_COSTRUZ`, `AQUISTI`…); alternativa: attività generica `PD66_ATTIVITAGEN` (`AG1`–`AG4` per orario ordinario/straordinario/festivo/straordinario festivo, `ING` Ingegneria);
- **Dipendente** — select `PD06_DIPENDENTI` (escludere i codici di test/inattivi: oggi 7 righe, 2 di test: codice vuoto "TEST LUDOVICA" e `999` "LILLI ALESSANDRO TEST");
- **Data** (`PD44_DATAREG`), **ore/minuti** ordinarie e/o straordinarie (`OREORD/MINORD/SECORD`, `ORESTRAORD/...`);
- **Note** (`PD44_NOTE`), opzionale;
- **Risorsa**: attrezzatura/macchina/squadra — solo dopo aver popolato `VC02_ARTICOLIEPU`/`VVC25_ATTREZZATURE`/`PD08_MACCHINA`/`PD10_SQUADRA` (oggi vuote). Per ora "risorsa" = dipendente; la maschera può già esporre il campo "Dipendente/Attrezzatura" con la secondaria disabilitata se mancano anagrafiche.

Flusso lato server (route Next.js, es. `POST /api/wbs/ore`):
1. autenticazione utente del portale (oggi assente: da introdurre prima di abilitare scritture) + autorizzazione e log audit (utente, timestamp, payload);
2. validazione input (lunghezze: progetto ≤25, nodo ≤25, attività ≤25, dipendente ≤5; valori ammessi; ore ≥0 e non contemporaneamente nulle; data valida);
3. **chiamata a `SPVC_TEST_VERSAMENTI`** (TypeOPER=0) con i parametri; se `@ERR <> 0` → messaggio d'errore mappato e nessuna scrittura;
4. calcolo dei campi derivati (come da dati/test di Alyante):
   - `@Valuta` da `PD68_PROGETTI.PD68_VALUTA_CG08` (o default `EURO`);
   - `@UMTempoDQR = 2` (ore) — da `PD05_INDUMTEMPO` / abitudine dei test;
   - `@COSTODQR` = costo orario dalla qualifica del dipendente: `PD06_CODQUAL_PD04` → `PD04_CODCOST_PD05` → `PD05_COSTO1..4` (ordinario/straordinario/festivo/straordinario festivo; per il dipendente `999` la qualifica `999` → costo 10);
   - `@IMPDQR = ore * @COSTODQR`;
   - `@INDCOSDQR`, `@CAUSALE`, `@PDC_*`, `@CONTO*`, `@INDTIPOVERS` → da definire con l'azienda/fornitore (nei dati test: `INDTIPOVERS=2`, `INDCOSDQR=0`, causale/conti NULL). Se non gestiti, valutare di passare gli stessi default dei test **chiedendo conferma ad Alyante**;
   - `@IdAtz`/`@LstAtz` (attrezzature) solo se si caricano risorse non-dipendente;
5. **transazione**: `SPVC_UPD_VERSAMENTI` → INSERT su `PD44_VERSORE` + `VC6A_LNKTAB`; recuperare l'ID (`SELECT SCOPE_IDENTITY()` oppure query su `(DITTA, CODDIP, CODPROG, CODATT, CODNODO, DATAREG)`);
6. eventuale elaborazione costi/WBS: verificare se va lanciata `SPPD_CONSCOSTI_REC`/`SPCI_ELABCOSTI` o se basta attendere i batch di Alyante (vedi nota “Costi WBS”);
7. risposta e refresh della vista WBS; registrare l'operazione nel log locale; predisporre "storna/elimina" con le stesse cautele (vedi `SPVC_REG_TESDELVERSORE`).

### Fase 3 — integrazione con la vista WBS
- Nella griglia `/wbs` aggiungere colonne "Ore uomo", "Ore uomo straord.", "Costo ore" (opzionale) calcolate dai versamenti del nodo; dettaglio con elenco versamenti per dipendente/data.
- Sul nodo progetto totale ore; confronto con `PD0D_FABBORE` (pianificato) quando verrà popolato; `PD0S_RISORSEATT` per il fabbisogno per qualifica (oggi vuoto).
- Il campo `PD0C_COSTOEFFETTIVO`/`PD0C_COSTOORDINATO` è valorizzato per pochi nodi (es. `331-19`: 15 € su `COMMESSA`, `PROG`, `PROGETTO`): **non** è il semplice prodotto delle ore di PD44 (6 versamenti test = 480 € sul progetto TEST/00): i costi WBS derivano da elaborazioni Alyante (SPPD/SPCI). Va verificato come e quando vengono aggiornati dopo l'inserimento delle ore.

## 4) Rischi e punti aperti

1. **Schema non documentato / nomi legacy** (`PD44_CODPROG_PD14` contiene codici `PD68`; CHAR con spazi; compatibilità 100). Usare sempre `RTRIM` nei confronti lato nostro; testare con i codici reali (es. `331-19`, `TEST/00`).
2. **Modulo quasi vuoto**: solo 6 righe test; reparti, squadre, macchine, attrezzature, risorse pianificate (`PD0S_RISORSEATT`) e fabbisogni (`PD0D_FABBORE`, `PD0D_COSTOORARIO`) sono vuoti → la maschera partirà con "per dipendente" e pianificazione ore non disponibile.
3. **Costi/contabilizzazione**: i campi costo/conti/causale alimentano la contabilità e il costo effettivo del progetto tramite SP di elaborazione; valori sbagliati possono alterare i costi. Prima di scrivere: decidere se caricare solo ore (costo 0) o valorizzare il costo con PD05 e chiedere conferma al fornitore; fare backup e test su copia.
4. **Nessuna API ufficiale**: il Web API non espone il versamento ore; la strategia è DB-level. Segnalare a TeamSystem per un'eventuale API ufficiale o per conferma delle SP.
5. **Sicurezza**: il portale oggi non ha autenticazione → prima di abilitare la scrittura serve login/ruoli; la connessione al DB gestionale deve usare un login dedicato con permessi minimi, non `sa`, e restare su VPN.
6. **Concorrenza**: usare transazioni; evitare doppi inserimenti (controllo per dato/dipendente/progetto/nodo/attività/ore); attenzione a eventuali controlli interni di Alyante su sovrapposizione ore.

## 5) Domande da chiarire prima di implementare
1. Si parte da "versamento ore per **dipendente**" (come il modello Alyante `PER DIPENDENTE`), lasciando attrezzature/macchine/squadre per dopo (anagrafiche vuote)?
2. Quante ore/giorno e con quale granularità (ore/minuti)? Si gestiscono ordinario + straordinario + festivo (con attività generiche `AG1`–`AG4`)?
3. Il costo orario va calcolato da `PD05_COSTIRIF` (per qualifica) o inserito manualmente / lasciato a 0?
4. Causale contabile e conti (`PD44_CODICE_CI03`, `PD44_PDC_*`, ...) vanno valorizzati (e con quali default) o lasciati vuoti come nei test?
5. Si procede con test di scrittura su una **copia di BEPWATER** (consigliato) o si vuole/può usare il progetto `TEST/00` in produzione con successiva pulizia?
6. Utenti/ruoli del portale abilitati al caricamento ore (dopo aver introdotto autenticazione)?

## 6) Riferimenti (oggetti DB BEPWATER)
`PD44_VERSORE`, `PD4A_PRVERSMODELLI`, `PD4B_PRVERSFIELD`, `PD4C_PRVERSLAYOUT`, `PD4D_PRVERSPERM`,
`PD68_PROGETTI`, `PD0C_NODO`, `PD0D_ATTIVITA`, `PD66_ATTIVITAGEN`, `PD06_DIPENDENTI`,
`PD04_QUALIFICHE`, `PD05_COSTIRIF`, `PD09_ORETURNI`, `PD0S_RISORSEATT`, `PD0H_LEGDISBAPROG`,
`VC6A_LNKTAB`, `SPVC_TEST_VERSAMENTI`, `SPVC_UPD_VERSAMENTI`, `SPVC_REG_TESDELVERSORE`,
`VPDS_RISORSEATT`, `VPDS_RISORSEATT_PRCONS`, `QLK_VISTAORECONSUNTIVEODL`.

## 7) Stato implementazione (2026-12-21) — ambiente di test

Scelte confermate dall'utente e realizzate:
- ambiente di **test**: nessuna particolare restrizione di sicurezza sul DB; connessione via `GESTIONALE_DB_*` in `.env.local` (`BEPWATER`, utente `sa`), credenziali non in git.
- versamento **per commessa/progetto e poi per dipendente**: il form parte dal progetto selezionato (`/wbs/ore?codProg=…`), poi dipendente, nodo WBS e attività.
- **costo orario predefinito 10 €/h** per dipendente (campo modificabile); importo = ore × costo.
- **causale e conti contabili popolati**: valuta `EURO`, UM tempo `2` (ore), `INDTIPOVERS=2`, causale `COST`, PDC `80`, conto origine `7200050000` (Salari e stipendi), conto destinazione `7200300000` (Altri costi del personale), stessi codici per VDS. In BEPWATER le tabelle di correlazione per la proposta automatica (`CI29`, `CI11`, `CI30`, `CI31`) sono vuote → valori scelti e passati direttamente alla SP.
- **tutti gli utenti** possono caricare/valorizzare (nessuna autenticazione sul portale).

File aggiunti: `lib/bepWater.ts`, `app/api/wbs/ore/route.ts`, `app/wbs/ore/page.tsx`; modificati `app/wbs/page.tsx` (colonne Ore uomo / Costo ore, link "Carica ore"), `app/page.tsx` (link "Carica ore"), `.env.example`.
Verifiche: vedi [activity-log.md](activity-log.md) — test #37 (2 h COMMESSA) e #38 (1 h PROGETTO), totale 3 h / 30 € sul progetto 331-19; validazione con nodo inesistente → HTTP 400 senza inserimento. I due versamenti di test sono lasciati sul progetto 331-19.
### Correzione (2026-12-21) — aggancio ai legami WBS del gestionale

Dopo la segnalazione "nel gestionale non vedo le ore caricate": il consuntivo WBS/Gantt di Alyante (SPPD_GANTTWBSDATA) aggancia PD44_VERSORE con PD44_CODNODO_PD0C = nodo e PD44_CODATTIVITA_PD0D = attività **solo** per le coppie presenti nei legami del piano (PD0G_DISBAPROG + PD0H_LEGDISBAPROG, PD0H_INDTIPORIGA=1). Per il progetto 331-19 l'attività INGEGNERIA è collegata al nodo PROG (non a PROGETTO/COMMESSA). Ora il form propone nodi del piano WBS e solo le attività collegate al nodo scelto; createVersamento rifiuta le coppie non valide (HTTP 400). I versamenti di test sono stati rifatti su PROG/INGEGNERIA (ID 44-45, 3 h, 30 €). Restano disponibili le attività generiche PD66 solo via API (non più esposte dal form).
### Correzione (2026-12-21) — fuso orario di PD44_DATAREG

La finestra Alyante **Interrogazione versamento tempi** filtra per `Data registrazione vers.` (`PD44_DATAREG`). I versamenti creati dal portale erano salvati con data UTC (21/12/2026 00:00 → 20/12/2026 23:00) perché node-mssql/tedious converte i `Date` JavaScript in UTC: la query per il 21/12/2026 non trovava righe. Corretto il driver con `useUTC: false` e riallineati i test (#44/#45 → `2026-12-21 00:00:00`). Verificato: filtro 21/12/2026 → 2 righe, 3 ore.
### Correzione (2026-12-21) — ore nell'Explorer e progetti senza struttura WBS

- Aggiunto il riepilogo ore per progetto/nodo nell'Explorer (`GET /api/wbs/ore/summary`): sottoetichetta "Ore uomo … · Costo ore …" su progetto, nodo e gruppo "Sottofasi (WBS)"; dettaglio con Ore uomo / Costo ore e totali WBS.
- I progetti senza struttura WBS (PD0G/PD0H) — es. `312-17` con il solo nodo `PROGETTO` — non hanno attività di progetto né legami: il form ora usa le attività generiche `PD66_ATTIVITAGEN` (AG1–AG4/ING), così il caricamento resta possibile (era già stato usato per le ore di 312-17). Per i progetti con struttura restano solo le coppie nodo/attività dei legami WBS.
- Riallineate +1 h le date dei versamenti caricati dal portale prima del fix `useUTC` (ID 39–43).
### Verifica (2026-12-21) — ore nel Costo effettivo della Console progetto

Dopo "Calcolo costi" con i versamenti #44/#45 (331-19, PROG + INGEGNERIA, 3 h × 10 €): PD0D_ATTIVITA.INGEGNERIA.PD0D_COSTOEFFETTIVO = 30 €; PD0C_NODO PROG/COMMESSA/PROGETTO COSTOEFFETTIVO da 15 a 45 €. Quindi la Console progetto (Situazione → Costi/ricavi) mostra il costo ore nel Costo effettivo, purché la coppia nodo/attività sia nei legami WBS e sia stato eseguito il Calcolo costi. I progetti senza piano WBS (es. 312-17) non attribuiscono il costo.
### Nodo WBS "Ore di lavoro" (2026-12-21)

Creato per tutti i 113 progetti di `PD68_PROGETTI` (ditta 1 e 2): nodo `ORE_LAVORO` ("Ore di lavoro") in `PD0C_NODO` + `PD0G_DISBAPROG`, attività `ORE_LAVORO` in `PD0D_ATTIVITA` e legame in `PD0H_LEGDISBAPROG` (`PD0H_INDTIPORIGA=1`). È un nodo radice trasversale, con costi a 0. La maschera `/wbs/ore` lo propone come predefinito; dopo re-sync `progetti` il nodo è in cache in 109/110 progetti (TEST/00 escluso, l'API non ne restituisce i nodi). I versamenti già caricati su coppie non valide restano da spostare su `ORE_LAVORO`/`ORE_LAVORO` per entrare nel Costo effettivo.