# Riferimento Unico Ambiente e Chiamate API

Documento unico e autoconsistente per configurare rapidamente nuovi ambienti TS-API (sviluppo, test, staging, produzione), senza dipendenze da altri documenti.

> In questo documento non sono riportate credenziali né host reali: i valori reali vanno in `.env.local` (ignorato da git). Guida operativa: [README.md](../README.md); stato corrente: [DEVELOPMENT_STATE.md](../DEVELOPMENT_STATE.md).

## 1) Endpoint e credenziali da configurare

Valori da impostare in `.env.local` (segnaposto):

- `GESTIONALE_API_URL=http://<host>:<porta>/api/v1`
- `GESTIONALE_USERNAME=<username>`
- `GESTIONALE_PASSWORD=<password>`
- `GESTIONALE_AUTH_SCOPE=1`

Note:

- `GESTIONALE_API_URL` e l'endpoint base del gestionale.
- `GESTIONALE_AUTH_SCOPE` viene inviato nell'header `Authorization-Scope`.
- Se sono presenti `GESTIONALE_USERNAME` e `GESTIONALE_PASSWORD`, viene inviata autenticazione Basic.

## 2) Variabili ambiente complete da portare in un nuovo ambiente

Template consigliato (valori di default sicuri: solo sync full manuale):

```env
# API Gestionale
GESTIONALE_API_URL=http://<host>:<porta>/api/v1
GESTIONALE_USERNAME=<username>
GESTIONALE_PASSWORD=<password>
GESTIONALE_AUTH_SCOPE=1

# Storage locale: SQL Server (unico provider supportato)
SYNC_STORAGE_PROVIDER=sqlserver
SQLSERVER_CONNECTION_STRING=Server=<server>;Database=<db>;User Id=<user>;Password=<pwd>;TrustServerCertificate=True;Encrypt=False;
SQLSERVER_SCHEMA=dbo
SQLSERVER_REQUEST_TIMEOUT_MS=300000
SQLSERVER_CONNECTION_TIMEOUT_MS=30000

# Sync behavior
SYNC_INCREMENTAL_ENABLED=false
SYNC_ON_DEMAND_ENABLED=false

# Gestionale Alyante - SQL Server per versamento ore (solo ambiente di test)
GESTIONALE_DB_SERVER=<host>
GESTIONALE_DB_PORT=1433
GESTIONALE_DB_NAME=<database gestionale>
GESTIONALE_DB_USER=<utente sql>
GESTIONALE_DB_PASSWORD=<password>
```

Note operative:

- `SYNC_STORAGE_PROVIDER=sqlserver` è l'unico valore supportato: il valore `json` non è più accettato e produce errore.
- Abilitare `SYNC_INCREMENTAL_ENABLED=true` solo dopo una sync completa di baseline.
- Abilitare `SYNC_ON_DEMAND_ENABLED=true` solo dopo baseline valida e verifica dei TTL (vedi paragrafo 3.4).
- Tuning opzionale on-demand: `SYNC_ON_DEMAND_ATTACH_WAIT_MS=3000`, `SYNC_ON_DEMAND_PAGE_SIZE=100`, `SYNC_ON_DEMAND_MAX_PAGES=1000`, `SYNC_ON_DEMAND_LOCK_TTL_MS=30000`.
- Valori SQL locali attuali: solo in `.env.local` (database cache locale `TSApiLocalCache`, schema `dbo`, utenza applicativa dedicata).

## 3) Parametri API usati dall'app

### 3.1 Parametri contesto standard

- `ambiente` (default UI/API locale: `"1"`)
- `utente` (default UI/API locale: `"TeamSa"`)
- `azienda` (default UI/API locale: `"1"`)

### 3.2 Paginazione e filtri

- `pageNumber` (default: `0`, **zero-based**)
- `pageSize` (default tipico: `100`)
- `filters` (mappa `chiave -> valore`)
- `extendedMode` (`true/false`)

### 3.3 Parametri sincronizzazione

- `syncMode`: `"full"` oppure `"incremental"` (default `"full"`)
- `overlapHours`: intero `1..168` (default `24`)
- `scope.type`: `"full"` oppure `"resource"` (default `"full"`)
- `scope.resource` (se `scope.type=resource`): `clienti|fornitori|articoli|ordini|righeOrdine|progetti`
- `scope.trigger`: `"manual"` oppure `"read-through"` (default `"manual"`)
- `pageSize`: default `100` (min `25`, max `1000`)
- `maxPages`: default `1000` (min `1`, max `5000`)

### 3.4 Sync on-demand (read-through)

Con `SYNC_ON_DEMAND_ENABLED=true`, una `GET /api/local/[resource]` può avviare/attendere una sync della risorsa quando la cache è stale. TTL per risorsa:

- `clienti`, `fornitori`, `progetti`: 24 ore
- `articoli`: 6 ore
- `ordini`, `righeOrdine`: 15 minuti

Con il flag a `false` (default) le GET locali servono solo la cache.

## 4) Endpoint locali principali

- `GET /api/local/clienti`
- `GET /api/local/fornitori`
- `GET /api/local/articoli`
- `GET /api/local/ordini`
- `GET /api/local/righeOrdine`
- `GET /api/local/progetti`
  - filtro esatto usato dalla vista WBS: `GET /api/local/progetti?codProgExact=<codice>&pageSize=5`
- `GET /api/local/meta`
- `POST /api/sync/start`
- `POST /api/sync/cancel`
- `GET /api/sync/status/{jobId}`
- `GET /api/sync/history`
- `GET/POST /api/dati` (accesso diretto/legacy al gestionale)

## 5) Bootstrap nuovo ambiente (procedura corta)

1. Creare il database cache (default `TSApiLocalCache`) ed eseguire `sql/sqlserver/001_init.sql`.
2. Creare `.env.local` dal template del paragrafo 2 con endpoint/credenziali del nuovo gestionale e connessione SQL Server.
3. Avviare l'app (`tools/server-control/start-server.cmd` oppure `npm run dev` / `npm run build && npm run start`).
4. Eseguire una sync baseline (`scope.type=full`, `syncMode=full`).
5. Eseguire test differenziale:
   - `scope.type=resource` su `clienti`/`fornitori`
   - poi `scope.type=full`, `syncMode=incremental` (solo con `SYNC_INCREMENTAL_ENABLED=true`)

## 6) Esempi chiamate (riutilizzabili)

### Avvio sync completa

```http
POST /api/sync/start
Content-Type: application/json

{
  "ambiente": "1",
  "utente": "TeamSa",
  "azienda": "1",
  "pageSize": 100,
  "maxPages": 1000,
  "syncMode": "full",
  "scope": { "type": "full", "trigger": "manual" }
}
```

### Avvio sync differenziale su singola risorsa

```http
POST /api/sync/start
Content-Type: application/json

{
  "ambiente": "1",
  "utente": "TeamSa",
  "azienda": "1",
  "pageSize": 100,
  "maxPages": 1000,
  "syncMode": "incremental",
  "overlapHours": 24,
  "scope": { "type": "resource", "resource": "ordini", "trigger": "manual" }
}
```

### Stato job

```http
GET /api/sync/status/{jobId}
```

### Stop job

```http
POST /api/sync/cancel
Content-Type: application/json

{ "jobId": "sync_..." }
```

## 7) Regole operative consigliate

- Primo avvio ambiente nuovo: sempre full sync.
- In produzione: abilitare `SYNC_INCREMENTAL_ENABLED=true` solo dopo baseline valida.
- Abilitare `SYNC_ON_DEMAND_ENABLED=true` solo dopo baseline valida e verifica dei TTL.
- Un solo job di sync attivo alla volta; un job rimasto attivo oltre 10 minuti viene marcato interrotto all'avvio successivo.
- Per problemi operativi:
  - impostare temporaneamente `SYNC_INCREMENTAL_ENABLED=false` (e `SYNC_ON_DEMAND_ENABLED=false` se attivo)
  - rilanciare una full sync.

## 8) Checklist validazione finale ambiente

- `GET /api/local/meta` risponde senza errori.
- `GET /api/sync/history` mostra job coerenti.
- Query locali su `clienti`, `fornitori`, `articoli`, `ordini`, `righeOrdine`, `progetti` restituiscono dati.
- Per `progetti` l'incrementale non è disponibile (nessun campo data nel DTO `Progetto`): viene eseguita una sync completa con fallback esplicito.
- La sync di `progetti` arricchisce ogni progetto con i nodi WBS letti dal dettaglio (`GET /Progetto/{codProg}` → campo `nodi`, array di `NodoPDDTO`), salvati in `cache_progetti.raw_json` e visibili nell'Explorer sotto "Sottofasi (WBS)".
- Una sync `full + incremental` parte in differenziale dove esiste baseline valida.
