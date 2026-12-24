# Architettura di QuickNotes

Questo documento descrive come è costruita l'app. Cosa deve fare è in [piano-implementazione-design.md](piano-implementazione-design.md). Lo stato del lavoro, con le prove, i difetti noti e le decisioni aperte, è in [stato.md](stato.md). Il registro delle tappe fatte con la versione Rust, che fino alla 0.3.1 ha preceduto quella Python, è in [piano-incrementale.md](piano-incrementale.md).

Il riferimento visivo è la tavola **Home** del [design](https://claude.ai/artifact/1ZCTE9XczJ49BE4LQyGN2h) ("Homepage · icone, schede VS Code, contenuto in riquadro").

Le sezioni dalle **Scelte tecniche** alla **Sicurezza** spiegano il perché delle cose e cambiano di rado. Gli elenchi che invecchiano a ogni versione (struttura del frontend, chiavi delle preferenze, misure) stanno solo qui e portano la data o la versione.

## Obiettivi

In ordine di priorità:

1. **Le note restano dell'utente.** File Markdown leggibili, compatibili con quelli già esistenti. L'indice si può sempre ricostruire.
2. **Gira sui PC aziendali.** Niente installer, niente amministratore, niente eseguibili non firmati.
3. **Fluidità.** Scrivere, cambiare scheda e aprire una vista non devono mai perdere un fotogramma per colpa dell'I/O.
4. **Tutto in locale.** Nessun dato esce dal computer, e l'app funziona senza rete.

### Limiti misurabili

Riferimento: questo PC, 1000 note generate da `scripts/genera_note.py` (o le note di `scripts/demo-note.mjs` dove serve). I comandi sono nella sezione [Misure](#misure).

| Misura | Obiettivo | 0.4.0 · 4 novembre 2026 | `main` dopo la 0.6.0 · 13 novembre 2026 |
|---|---|---|---|
| Avvio a freddo fino alla nota di oggi disegnata, dalla creazione del processo | < 1,5 s | 1,33 s | 1,52 s |
| Finestra già attiva nell'area di notifica, seconda apertura visibile | < 300 ms | 0,27 s | 0,49 s |
| Tasto premuto, carattere a schermo | < 16 ms | 4–6 ms | 4–6 ms, anche con 2000 righe in più |
| Cambio scheda | < 50 ms | 28 ms | 26 ms |
| Ricerca Ctrl K, risultati a ogni tasto | < 30 ms | mediana 20 ms, 95° percentile 31 ms | mediana 20 ms, 95° percentile 25 ms |
| Allineamento dell'indice senza modifiche | < 100 ms, senza bloccare l'interfaccia | 50 ms | 50 ms |
| Indicizzazione completa (primo avvio) | < 2 s | 0,82 s | 2,5 s |
| Memoria del processo a riposo, escluso WebView2 | < 100 MB | 76 MB | 73 MB |

**Le due colonne non sono confrontabili per intero.** Il 13 novembre il codice della 0.4.0, misurato di nuovo, ha impiegato anch'esso 2,5 s per l'indicizzazione completa: la differenza su quella riga viene dallo stato del PC (antivirus, alimentazione, cache del disco), non dal codice. Avvio e riapertura non sono stati confrontati allo stesso modo. Prima di cercare un rallentamento vanno misurate le due versioni nello stesso momento.

La versione Rust aveva obiettivi più stretti sull'avvio (400 ms) e sulla memoria (40 MB): l'avvio di Python e di .NET costa circa un secondo e una quarantina di MB. È il prezzo della portabilità, vedi sotto.

## Scelte tecniche

### Python con pywebview, non Rust con Tauri

Fino alla 0.3.1 l'app era in Rust con Tauri 2. Funzionava, ma l'eseguibile non firmato non si poteva avviare su un PC aziendale. La versione Python gira con il Python "embeddable" ufficiale di python.org, il cui `python.exe` è firmato dalla Python Software Foundation, e non chiede di installare nulla.

| Opzione | PC aziendale | Interfaccia | Esito |
|---|---|---|---|
| **Python + pywebview + WebView2** | `python.exe` firmato, cartella portatile | La stessa: Svelte 5 + CodeMirror 6 | **Scelta** |
| Rust + Tauri 2 | Eseguibile non firmato, bloccato | La stessa | Abbandonata con la 0.4.0 |
| Python + Qt WebEngine | Funziona, ma lo zip passa da 14 a ~150 MB | La stessa | Riserva, se .NET fosse bloccato |

pywebview su Windows apre una finestra WinForms (.NET Framework, tramite pythonnet) con dentro WebView2, lo stesso motore di Tauri. L'interfaccia è rimasta identica: è cambiato solo il backend.

Come si riducono i costi dell'avvio:

- **Una sola istanza, residente nell'area di notifica.** Chiudere la finestra la nasconde: riaprirla è quasi immediato.
- **Finestra con lo sfondo del tema già impostato**, visibile da subito: pywebview non carica la pagina in una finestra nascosta. Con l'avvio con Windows (`--nascosta`) la finestra si mostra trasparente finché la pagina non è pronta, poi si nasconde.
- **Dati pronti prima della pagina.** Python inietta tema, preferenze e nota di oggi nella pagina (`window.__QN__`), quindi la prima schermata non aspetta nessuna chiamata.
- **Prima la struttura, poi l'editor**, in blocchi separati compilati da Vite. Le viste si caricano solo quando si aprono.
- **Indice in sottofondo.** Nessuna operazione su disco blocca la finestra.
- **La nota rapida si prepara nascosta** 1,5 secondi dopo l'avvio, così Ctrl Alt N è immediato.

### Struttura del repository

```
quicknotes/                pacchetto Python: nucleo, app, server MCP (moduli nella sezione Backend)
  webui/                   interfaccia compilata (npm run build), non versionata
frontend/                  Svelte 5 + CodeMirror 6, compilato da Vite (cartelle nella sezione Frontend)
scripts/                   prove dal vivo, misure, note di prova, costruzione dello zip e rilascio
tests/                     prove del nucleo e del server MCP (unittest)
docs/                      questo documento, stato del lavoro, design, rilascio, guida per i colleghi
rilasci/                   zip e descrizione di ogni versione, preparati da scripts/rilascio.mjs, non versionata
```

Il server MCP è lo stesso pacchetto avviato come `python -m quicknotes mcp`: lo avvia Claude a ogni sessione e non carica né pywebview né .NET.

### Dipendenze

| Compito | Libreria | Note |
|---|---|---|
| Finestre | `pywebview` 6 (WinForms + WebView2, tramite `pythonnet`) | |
| Area di notifica | `NotifyIcon` di .NET, con il menu nativo `ContextMenu` | pythonnet è già caricato da pywebview: nessuna dipendenza in più |
| Tasti globali | `RegisterHotKey` di Windows, con `ctypes` | Niente hook sulla tastiera, che un antivirus potrebbe scambiare per un keylogger |
| Istanza singola | Named pipe (`multiprocessing.connection`) | Il nome viene dall'utente di Windows: con `USERNAME=qn-prova` una prova gira accanto all'app aperta |
| Modifiche esterne ai file | `FindFirstChangeNotification` di Windows, con `ctypes` | Più un controllo ogni 10 secondi per le cartelle che non avvisano |
| Indice e ricerca | `sqlite3` della libreria standard, con FTS5 | |
| Frontmatter | `PyYAML` con libyaml | Solo per leggere e per scrivere i metadati modificati |
| MCP | Scritto a mano su `json` | Solo strumenti e prompt |
| Editor | CodeMirror 6, con `@codemirror/search` e `@codemirror/language-data` | |
| Grafo | `d3-force`, disegnato su canvas | |
| Markdown nell'Anteprima | `marked` e `DOMPurify` | |

## Compatibilità con i dati esistenti

In `~/QuickNotes` e `~/.quicknotes` ci sono note e configurazione reali, scritte anche dalle versioni precedenti. L'app li usa così come sono.

| Elemento | Comportamento |
|---|---|
| Cartella delle note | `notes_dir` da `~/.quicknotes/config.json`, oppure `QUICKNOTES_DIR` |
| Configurazione | Stesso file, oppure `QUICKNOTES_CONFIG_DIR`. Le chiavi sconosciute vengono conservate. I tasti in formato pynput (`<ctrl>+<alt>+n`) si convertono alla lettura |
| Id di una nota | Il nome del file senza estensione |
| Nota del giorno | `AAAA/MM/AAAA-MM-GG-giornata.md`, senza rinominare nulla. Il file nasce quando ci si scrive: aprire l'app, sfogliare i giorni o cliccare un giorno del Calendario mostra una nota vuota che non esiste ancora (`store.open_note`, `exists: false`) |
| Meeting e note | `AAAA/MM/AAAA-MM-GG-HHMM-titolo.md` |
| Progetti | `progetti/<chiave>.md` con `type: project`; le azioni chiuse archiviate vanno in `progetti/<chiave>.archivio.md` |
| Azioni da smistare | `da-smistare.md` in cima alla cartella, con `type: inbox` |
| Rinomina | Cambia `title` (o il primo `# Titolo`, se il frontmatter non lo ha) e il nome del file, che conserva data e ora in testa. I `[[link]]` delle altre note che la citano, per id o per titolo, vengono riscritti; quelli nei blocchi di codice no. La nota del giorno non si rinomina |
| Elimina | Il file va nel Cestino di Windows. Dove il Cestino non c'è (cartelle di rete) va in `.quicknotes/cestino/`. Le immagini restano. La nota di oggi non si elimina |
| Sintassi | `@persona`, `#tag`, `#progetto/area`, `- [ ]` con gli stati `[/]`, `[w]`, `[?]`, `[-]`, `[x]`, `due:` (anche `entro:` e `scadenza:`), `scheduled:`, `done:`, `prio:alta|media|bassa` (anche `priorità:`, `priority:` e `high`, `medium`, `low`), `!decisione` (anche `!decision`, `!dec`), `[[id\|Titolo]]`, `[[Titolo]]`, `![[….excalidraw]]` |
| Audio | `AAAA/MM/audio/<id>-HHMMSS.wav` e righe `🎙️ [Registrazione HH:MM (durata)](file)`, scritti dalla versione Rust. Le righe si leggono, ma i file non si riproducono e **la versione Python non registra**: vedi [Registrazione](#registrazione-non-disponibile) |
| Trascrizioni | `### Trascrizione HH:MM`, con paragrafi `[mm:ss]`. `parser.recordings` e `parser.transcript_lines` le leggono per Calendario e Ctrl K; una registrazione cade nel giorno della nota che la contiene |
| Immagini | `images/` accanto alla nota, con `![](images/…)`. Incollate o trascinate: `images/AAAA-MM-GG-HHMMSS.png`. La pagina le carica dal server locale, che serve solo immagini vere dentro la cartella delle note |
| Indice | File `<note>/.quicknotes/index-v4.db`. Il nome del file è rimasto quello della 0.4.0: la versione dello schema (oggi 7) sta in `PRAGMA user_version`, e se non corrisponde l'indice si ricostruisce. Gli indici delle versioni Rust (`index.db`, `index-v3.db`) non vengono toccati |

**Un salvataggio non riscrive ciò che non è cambiato.** Il frontmatter resta testo esattamente com'era finché non si modificano i metadati, e gli a capo restano quelli del file (anche `\r\n`). I file si leggono senza conversione degli a capo e si scrivono in modo atomico.

**Isolamento durante lo sviluppo:** ogni prova usa cartelle temporanee, tramite `QUICKNOTES_DIR` e `QUICKNOTES_CONFIG_DIR`.

## Il percorso di un dato

Tre esempi che attraversano tutti gli strati. I dettagli di ciascuno sono nelle sezioni Backend e Frontend.

**1. Scrivere in una nota.**

1. CodeMirror aggiorna il testo in `docs[id]` (`state/documents.svelte.js`, `setText`). Il tasto è già a schermo: niente aspetta il disco.
2. Dopo 350 ms senza altri tasti parte `save_note(id, base, body)`, dove `base` è il testo da cui era partita la modifica. Un solo salvataggio per nota alla volta; ciò che arriva nel frattempo riparte alla fine.
3. `api.js` lo passa a `window.pywebview.api.invoke`, che pywebview esegue in un thread nuovo. `Commands.dispatch` chiama `store.save_if_unchanged`.
4. Lo store, sotto il lock delle modifiche, rilegge il file. Se non contiene più `base`, il file è cambiato fuori dall'app: non scrive e restituisce il testo del disco; la pagina salva il testo dell'utente in una nota "(conflitto HH:MM)" e mostra quello del disco. Altrimenti scrive il file in modo atomico e aggiorna l'indice nello stesso passaggio.
5. La pagina aggiorna `base`. Python non annuncia i salvataggi dall'editor, quindi se tra il testo vecchio e quello nuovo sono cambiate le righe d'azione o le intestazioni (che decidono il progetto) la pagina emette da sé `index-updated` (`emit` di `api.js`): contatori della barra laterale, viste aperte e Micio, che riconta le azioni fatte (`pet_done`), si aggiornano come per una modifica esterna. Un salvataggio che tocca solo il testo normale non ricarica nulla.

**2. Cambiare un'azione da una vista** (spunta, stato, `scheduled:`, sposta nel progetto).

1. La vista chiama una funzione di `state/actions.svelte.js`. `mutate` salva prima la nota se è aperta con modifiche in sospeso, altrimenti la riga attesa non corrisponderebbe.
2. Il comando (`set_action_done`, `set_action_status`, `move_action`…) riceve nota, riga e testo della riga. Lo store controlla che la riga contenga ancora quel testo, la riscrive con le funzioni pure di `edit` e aggiorna l'indice. I comandi che toccano più note emettono `index-updated`.
3. Se la nota è aperta in una scheda, il testo nuovo arriva all'editor come differenza (`onExternalChange`): la modifica resta annullabile con Ctrl Z.
4. La pagina ricarica la bacheca e i contatori, e Micio riconta.
5. L'avviso che racconta la modifica ha Annulla (e Ctrl Z fuori dai campi di testo). `Commands.dispatch` esegue i comandi in `UNDOABLE` dentro `store.journal()`, che per ogni file scritto ricorda il testo di prima e quello di dopo; `undo` rimette il testo di prima solo se il file è ancora quello di dopo. Si annulla solo l'ultima modifica, una volta.

**3. Una modifica fuori dall'app** (Claude via MCP, Obsidian, una sincronizzazione).

1. Windows avvisa che qualcosa è cambiato nella cartella; dopo 200 ms senza altri avvisi un thread allinea l'indice ai file.
2. Se qualche nota è cambiata, la pagina riceve `note-changed` con gli id e `index-updated`.
3. Le note aperte senza modifiche in sospeso prendono il testo nuovo come differenza; quelle con modifiche passano dal controllo del conflitto al salvataggio successivo. Barra laterale, viste aperte e Micio si ricaricano su `index-updated`.

## Backend

| Modulo | Compito |
|---|---|
| `parser` | Frontmatter, persone, etichette, azioni con stato, madre, descrizione e intestazioni sopra la riga, decisioni, righe di log, link, titoli, registrazioni e righe delle trascrizioni. Funzioni pure |
| `migrate` | Migrazione delle note di prima della 0.6.0: `plan` propone progetti (dalle intestazioni dei daily e dalle etichette fuori da un progetto) e righe da cambiare per regola, `apply` copia la cartella e applica le scelte. Usata dalla vista Migrazione e da `scripts/migra_note.py` |
| `projects` | Note di progetto (`type: project`) e regole che assegnano progetto e area a un'azione, una decisione o una riga di log |
| `edit` | Modifiche su una riga o su un corpo: `with_done`, `with_due`, `with_status`, `with_scheduled`, `with_checked`, `with_person`, `with_tag`, `with_description`, `add_to_section`, `add_to_area`, `with_status_paragraph`. Funzioni pure |
| `index` | Schema SQLite, indicizzazione, interrogazioni (ricerca, azioni con filtri per progetto, area e stato, decisioni, progetti, log, persone, etichette, collegamenti, grafo) |
| `store` | Lettura e scrittura atomica dei file, allineamento dell'indice, operazioni sulle azioni (stato, `scheduled:`, sposta nel progetto), progetti (crea, stato, paragrafo «A che punto siamo», archivia fatte), rinomina ed eliminazione, immagini |
| `dates` | Titolo del giorno, etichette e colonne delle scadenze |
| `views` | Dati pronti per le viste: `agenda`, `project_page`, `weekly_review`, `action_board`, `calendar_data`, `person_page`, `people_list`, `tag_page`, `full_graph`, `search_all` |
| `commands` | I comandi della pagina: `cmd_<nome>`, con gli argomenti da camelCase a snake_case |
| `app` | Finestre, server locale, area di notifica, nota rapida, tasti globali, istanza singola, modifiche esterne |
| `system` | Link e cartelle, Cestino di Windows, avvio con Windows (`HKCU\…\Run`), percorsi di `python.exe` e `pythonw.exe` |
| `mcp` | Server MCP su stdio: 16 strumenti e 2 prompt (`riepilogo_settimanale`, `briefing_meeting`) |
| `check` | `python -m quicknotes verifica` |
| `config` | Lettura e scrittura della configurazione |

**Ctrl K (`search_all`):** note dalla ricerca a testo pieno (15), poi, se una parola ha almeno tre lettere, azioni aperte e decisioni che contengono tutte le parole (5 ciascuna) e le righe `[mm:ss]` delle trascrizioni nelle note già trovate (5). Ogni risultato porta la riga della nota, che si apre mostrandola.

Il riconoscimento di `@` e `#` è scritto a mano: le regole guardano il carattere precedente, e saltando da un `@` o `#` al successivo è anche veloce. Le prove in `tests/` sono le stesse della versione Rust, con gli stessi risultati attesi.

**Indice:** le righe di `notes_fts` hanno lo stesso `rowid` della nota in `notes`, così si cancellano senza scorrere la tabella a testo pieno, dove il percorso non ha un indice.

**Progetti e aree (schema 7):** un'azione prende il progetto dalla prima di queste fonti: etichetta gerarchica sulla riga (`#progetto/area`), etichetta che è un progetto o un suo alias, intestazione sopra la riga, azione madre, campo `project` della nota (o la nota di progetto stessa). Le aree sono le altre etichette della riga e della madre, più le intestazioni che sono aree dichiarate del progetto; la prima è quella dichiarata. `actions` ha le colonne `status`, `scheduled`, `project`, `topics`; `projects` elenca le note di progetto; `logs` le righe puntate dei daily che hanno un progetto. Quando cambia una nota di progetto (chiave, titolo, alias o aree) l'assegnazione può cambiare ovunque, quindi si rileggono tutte le note: con mille note circa un secondo.

**`action_seen`:** fuori dalle tabelle che si ricostruiscono, ricorda per ogni testo d'azione da quando esiste e da quando ha il suo stato. Serve ad Agenda e Revisione per i task fermi e le attese lunghe; la chiave è il testo, così un'azione spostata nel progetto conserva l'età. Se si cancella l'indice riparte dalla data della nota.

**Agenda e Revisione:** ogni azione compare nella prima sezione (o passo) in cui rientra. Le soglie sono in `views.py`: 2 giorni per "da smistare", 7 per le attese, 14 per i task fermi, 7 per ricordare la Revisione; la data dell'ultima sta in `config.ui.lastReview`.

### Concorrenza

- **Le scritture** passano da un lock su file e indice, e le modifiche di tipo leggi-cambia-scrivi da un secondo lock: due salvataggi non possono mai incrociarsi.
- **Le letture** usano una connessione SQLite separata in modalità WAL, quindi non aspettano una scrittura.
- **I comandi** arrivano dalla pagina in thread separati (pywebview ne avvia uno per chiamata): la finestra non aspetta mai il disco.
- **All'avvio** un thread allinea l'indice ai file; le viste si aggiornano quando finisce.
- **Modifiche esterne:** Windows avvisa quando cambia qualcosa nella cartella delle note; dopo 200 ms senza altri avvisi l'indice si allinea e la pagina riceve `note-changed`. Le scritture dell'app aggiornano già l'indice, quindi lì l'allineamento non trova nulla.
- **Il server MCP** è un altro processo. Scrive sugli stessi file e l'indice è protetto da WAL e da un'attesa di 10 secondi sui lock. L'app vede le sue modifiche grazie agli avvisi di Windows.
- **Thread della finestra:** gli eventi di pywebview come `closing` girano sul thread di WinForms. Da lì non si chiama mai `run_js`, che aspetterebbe una risposta che solo quel thread può dare: il lavoro passa a un altro thread.

### Pagina, comandi ed eventi

- La pagina arriva da un server HTTP su `127.0.0.1`, porta casuale, con un prefisso segreto nell'indirizzo. HTTP/1.1 con connessioni riusate: con HTTP/1.0 ogni file aprirebbe una porta nuova.
- I comandi passano da `window.pywebview.api.invoke(nome, argomenti)` e rispondono `{ok}`, `{err}` con un messaggio da mostrare, o `{missing}`. La pagina non riceve mai percorsi da usare direttamente.
- Gli eventi arrivano con `window.__qnEmit(nome, dati)`: `index-updated`, `note-changed`, `open-page`, `window-shown`, `flush`, `flush-and-close`, `toast`, `capture-open`.
- Le immagini incollate arrivano come byte con una `POST` allo stesso server.

## Frontend

Elenco aggiornato al 13 novembre 2026.

```
frontend/src/
  main.js                 sceglie la finestra: principale o nota rapida
  App.svelte              guscio della finestra principale: tasti, eventi da Python, livelli sopra le schede
  api.js                  chiamate al backend ed eventi; senza Python (npm run dev) restituisce valori di ripiego
  theme/                  6 temi, Personalizzato, Automatico, tinte delle etichette e dei progetti
  state/                  stato condiviso, vedi sotto
  shell/                  barra laterale e striscia compressa, titolo, gruppi e schede, pagina, icone, nav.js
  note/                   pagina della nota, editor (regole, suggerimenti, tabelle, anteprima viva), Anteprima
  views/                  Agenda, Azioni, Revisione, Progetto, Calendario, Persone, Persona, Etichetta, Grafo,
                          Micio, Migrazione, Guida, Impostazioni, più i componenti che condividono
  overlays/               ricerca Ctrl K, nota rapida, finestra di conferma
  pet/                    Micio: comportamento, sprite, oggetti della stanza, preferenze
```

### Stato condiviso

| Modulo | Contenuto |
|---|---|
| `state/app.svelte.js` | Preferenze salvate in `config.ui`, tema, colori di etichette e progetti, contatori della barra laterale (comando `sidebar`), avvisi, finestra di conferma |
| `state/layout.svelte.js` | Gruppi di schede (fino a 4), schede chiuse da riaprire, cronologia Indietro/Avanti, dimensioni dei gruppi |
| `state/documents.svelte.js` | Testo delle note aperte, salvataggio con controllo del conflitto, modalità di ogni scheda, rinomina, eliminazione, modifiche esterne |
| `state/actions.svelte.js` | Bacheca delle azioni e tutte le modifiche alle azioni e ai progetti |
| `state/actionQuery.js` | Il campo Filtra e i filtri a scelta multipla della vista Azioni. Funzioni pure, con prove (`actionQuery.test.js`) |
| `pet/store.svelte.js` | Micio: nome, mantello, dimensione, crocchette, oggetti |

**Pagine.** Ogni scheda è l'id di una pagina: `note:<id>`, `project:<chiave>`, `person:<nome>`, `tag:<nome>`, `view:<nome>` o `settings`. `shell/Page.svelte` sceglie il componente: la pagina della nota è sempre caricata, le viste arrivano con `import()` la prima volta che si aprono. Titoli e icone delle pagine sono in `shell/nav.js`.

**Preferenze.** Tutto ciò che l'interfaccia ricorda sta in `config.json` sotto `ui`, salvato dal comando `save_ui` 400 ms dopo l'ultima modifica. Python le inietta nella pagina all'avvio, quindi non servono chiamate per leggerle.

| Chiavi di `ui` | Cosa ricordano |
|---|---|
| `theme`, `custom` | Tema scelto e colori del tema Personalizzato |
| `side`, `sideW`, `showPins`, `favs`, `viewOrder`, `viewVis`, `projOpen` | Barra laterale: aperta o compressa, larghezza, preferiti, ordine e visibilità delle viste, progetti aperti |
| `layout`, `titles` | Gruppi, schede e loro dimensioni; ultimi titoli noti delle pagine |
| `noteW`, `viewW` | Larghezza del testo nelle note e nelle viste |
| `actView`, `actGroup`, `actGroupV`, `boardDone`, `actF`, `actPaused`, `actViews` | Vista Azioni: bacheca o elenco, raggruppamento, fatte visibili, filtri, progetti in pausa, viste salvate |
| `tagColors` | Colore scelto per etichette e progetti |
| `lastReview` | Data dell'ultima Revisione settimanale |
| `pet` | Micio, vedi sotto |

**Colori di etichette e progetti.** `theme/themes.js` ha una tavolozza di tinte, ognuna con una versione per i temi scuri e una per quelli chiari. Senza una scelta, un'etichetta prende una tinta stabile ricavata dal nome. La chiave di un progetto è anche la sua etichetta (`#chiave`), quindi progetti ed etichette condividono `tagColors`, e `#progetto/area` prende il colore di `#progetto`. La scelta si fa con un solo componente, `views/ColorChoice.svelte`, dalla vista Progetto, dalla vista Etichetta e da Impostazioni › Colori.

### Micio

Un solo gatto per tutta l'app, con quattro contesti (`pet/brain.svelte.js`): **app**, in fondo alle schede (`PetLayer.svelte`, un livello che lascia passare i clic tranne sul gatto); **room**, nella sua stanza mentre la vista Micio è aperta; **game**, durante il minigioco; **off**, nascosto.

- **Sprite:** il Cat Pack di Glem, diviso in tre livelli (corpo da tingere, dettagli, occhi) in `pet/sprite/`. `pet/tinta.js` compone su un canvas il foglio già colorato per il mantello scelto, una volta per colore. Le animazioni sono classi CSS generate da `pet/animazioni.js`, calibrate fotogramma per fotogramma nel [Banco animazioni](https://claude.ai/artifact/TkpC2pyZyf74JhJhn9fuUr).
- **Crocchette:** non si contano a parte. Il comando `pet_done` conta nell'indice le azioni completate da `since`, il giorno in cui è arrivato Micio: 5 crocchette ciascuna, quindi valgono anche quelle spuntate in Obsidian o da Claude. Si aggiungono quelle vinte al minigioco (`bonus`) e si tolgono quelle spese nel negozio (`spent`).
- **Preferenze** in `ui.pet`: `name` (vuoto: si chiama Micio), `since`, `bonus`, `spent`, `owned`, `placed`, `coat`, `scale`, `out` (passeggia, gioca o nascosto), `best`.

### Regole per la fluidità

- **Nessuna libreria di componenti.** CSS semplice con variabili per i temi. Nei gruppi di schede, cambiare tema cambia solo le variabili.
- **Le schede restano montate solo se servono:** l'`EditorState` di ogni scheda si conserva, ma esiste una sola vista CodeMirror per gruppo. L'`EditorState` sopravvive al componente: i suoi callback non devono leggere proprietà del componente, ma valori copiati alla creazione.
- **Elenchi lunghi virtualizzati:** obiettivo non ancora realizzato. Oggi bacheca e ricerca disegnano tutto; le azioni fatte senza data sono limitate a 30.
- **Salvataggio con un breve ritardo** e invio in sottofondo: scrivere non aspetta mai il disco.
- **Animazioni solo su `transform` e `opacity`.** Micio, i minigiochi e le nuvolette rispettano `prefers-reduced-motion`; non c'è un'impostazione dell'app per spegnere le animazioni.

La finestra principale usa la cornice di Windows: in WinForms una finestra senza cornice non si ridimensiona dai bordi. `shell/TitleBar.svelte` mostra solo il titolo della scheda attiva. La nota rapida è senza cornice e si trascina dall'intestazione (`pywebview-drag-region`).

## Registrazione (non disponibile)

La registrazione audio con trascrizione era la tappa 12 della versione Rust ([piano-incrementale.md](piano-incrementale.md)), mai completata, e **la versione Python non la ha**. Restano nell'interfaccia alcune tracce:

- il tasto globale **Ctrl Alt R** (`hotkeys.toggle_recording`): l'app lo registra, quindi le altre app non lo ricevono, e premendolo apre la finestra con l'avviso "La registrazione arriva con la tappa dell'audio";
- **Registra** nella striscia compressa mostra lo stesso avviso; il pulsante **Registra** in fondo alla barra laterale aperta non fa nulla;
- in Impostazioni › Note e registrazione, modello, lingua e minutaggio si salvano in `config.json` senza effetto.

Le righe delle registrazioni e le trascrizioni già scritte nelle note si leggono e si cercano normalmente. I file audio non si riproducono dall'app: l'Anteprima non ammette `<audio>` e il server locale serve solo immagini.

## Sicurezza

Le note possono arrivare da Claude o da una cartella sincronizzata, quindi il loro contenuto non è affidabile.

- **Content Security Policy** inviata con la pagina: solo gli script dell'app e i dati d'avvio (con un nonce diverso a ogni risposta), nessuna connessione verso l'esterno, nessun `<object>`, `<iframe>` o form. Sono ammessi solo gli stili in linea, necessari a Svelte e CodeMirror. Il ponte di pywebview arriva da WebView2, non dalla pagina, quindi la politica non lo tocca.
- **HTML generato sempre sanificato** con DOMPurify (`note/preview.js`), senza stili, classi e id presi dalla nota. I link esterni passano da `open_url`, solo `http` e `https`.
- **Percorsi:** la pagina indica le note per id. Python risolve il percorso e controlla che resti nella cartella delle note.
- **Server locale:** ascolta solo su `127.0.0.1` e risponde solo con il prefisso segreto. Serve i file dell'interfaccia e, sotto `qnfile/`, solo immagini vere dentro la cartella delle note (riconosciute dai primi byte; niente SVG): rifiuta `..`, percorsi assoluti, le note stesse e i file di sistema.
- **Tasti globali** con `RegisterHotKey`: nessun hook sulla tastiera.

## Misure

| Comando | Cosa misura |
|---|---|
| `.venv/Scripts/python scripts/genera_note.py <cartella vuota> 1000` | Genera le note e misura indicizzazione, allineamento, ricerca e azioni |
| `node scripts/misura-avvio.mjs <cartella> [ripetizioni]` | Avvio a freddo: `dati pronti`, `indice allineato`, `prima pittura` e la riapertura da una seconda istanza. Usa `QUICKNOTES_TRACE=<file>`, in cui l'app scrive le tappe in ms dalla creazione del processo |
| `node scripts/cdp.mjs <cartella con 1000 note> "" scripts/misura-ricerca.mjs` | Ricerca Ctrl K a ogni tasto |
| `node scripts/cdp.mjs <cartella con demo-note.mjs> "" scripts/misura-latenza.mjs` | Scrittura (dalla traccia della timeline), cambio scheda e memoria. Il passaggio sulla lista unica di 500 righe oggi non è affidabile, vedi i difetti noti in [stato.md](stato.md) |

Con l'app dell'utente aperta, le misure e le prove si avviano con `USERNAME=qn-prova` davanti al comando: l'istanza di prova non finisce nella finestra dell'utente (non avrà i tasti globali, già presi).

**Prova con input di sistema veri:** `scripts/prova-sistema.mjs` usa `scripts/win.mjs`, che tiene aperto un PowerShell con poche funzioni Win32: elenca le finestre del processo, preme tasti e muove il mouse come una persona, manda all'icona dell'area di notifica il messaggio che WinForms riceve quando la si clicca (la sua finestra nascosta si chiama `QuickNotes · area di notifica`) e legge le voci del menu aperto per cliccarle. Così prova tasti globali, primo piano, Alt F4, menu, barra del titolo, bordi e trascinamento delle schede. Mentre gira il PC non va usato, e non deve esserci un'altra QuickNotes aperta.

## Come si sviluppa

| Comando | Effetto |
|---|---|
| `.venv/Scripts/python -m unittest discover -s tests` | Prove del nucleo e del server MCP, in cartelle temporanee |
| `npm --prefix frontend test` | Prove del frontend: regole dell'editor e filtri della vista Azioni |
| `npm --prefix frontend run build` | Interfaccia compilata in `quicknotes/webui/` |
| `.venv/Scripts/python -m quicknotes [--debug]` | L'app, con gli strumenti di sviluppo se `--debug` |
| `node scripts/demo-note.mjs <cartella>` | Note di prova simili a quelle del design (anche `demo-progetti.mjs` e `demo-migrazione.mjs`, vedi [stato.md](stato.md)) |
| `node scripts/cdp.mjs <cartella> <foto.png> [script.mjs]` | Avvia l'app in cartelle di prova, la guida via CDP, fotografa e segnala gli errori della pagina. `scripts/prova-*.mjs` sono le prove da usare come `script.mjs`; se una prova fallisce, stampa lo stato della pagina e la coda del registro |
| `node scripts/prova-python.mjs` | Prova completa dell'app su note di prova, senza altri preparativi |
| `node scripts/rilascio.mjs --note "…"` | `QuickNotes.zip` e la descrizione della release in `rilasci/v<versione>/`. Vedi [rilascio.md](rilascio.md) |

Per ogni prova serve una cartella diversa: quale preparare per ciascuna è nella tabella delle prove di [stato.md](stato.md).
