// Prova la vista Azioni nell'app vera: ogni modifica deve ritrovarsi corretta nel file.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const assert = (cond, msg) => {
  if (!cond) throw new Error(`FALLITO: ${msg}`);
  console.log(`ok: ${msg}`);
};

export default async function (page, { notes }) {
  const now = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const iso = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
  const dir = join(notes, String(now.getFullYear()), p(now.getMonth() + 1));
  const daily = join(dir, `${iso}-giornata.md`);
  const read = () => readFileSync(daily, 'utf8');

  await page.waitForSelector('.cm-content');
  // Raggruppa è un menu: si apre, si sceglie la voce.
  const groupBy = async (label) => {
    await page.getByRole('button', { name: /^Raggruppa/ }).click();
    await page.getByRole('menuitemradio', { name: label, exact: true }).click();
    await page.waitForTimeout(200);
  };
  await page.getByRole('button', { name: 'Azioni', exact: false }).first().click();
  await page.waitForSelector('.column');
  // Azioni parte raggruppata per progetto; qui servono le colonne per scadenza.
  await groupBy('Scadenza');
  await page.waitForTimeout(300);
  const titles = await page.locator('.col-title').allInnerTexts();
  assert(titles.includes('In ritardo') && titles.includes('Oggi e domani') && titles.includes('Senza scadenza'), `colonne presenti: ${titles.join(', ')}`);

  const card = page.locator('.act', { hasText: 'Richiamare' }).first();
  await card.getByRole('button', { name: /^Persona Marco/ }).click();
  await page.locator('.pop input').fill('Elena');
  await page.locator('.pop .opt', { hasText: '@Elena' }).click();
  await page.waitForTimeout(500);
  assert(read().includes('- [ ] Richiamare @Elena per il preventivo'), 'la persona si sostituisce dentro la frase');

  const moved = page.locator('.act', { hasText: 'Provare il modello' }).first();
  await moved.hover();
  assert((await moved.locator('.pills button', { hasText: /^\+/ }).count()) === 0, 'sulla scheda non ci sono più i + per ogni campo');
  await moved.getByRole('button', { name: /^Dettagli/ }).click();
  await page.locator('.pop .opt', { hasText: 'Scadenza' }).click();
  await page.locator('.pop .opt', { hasText: 'Domani' }).click();
  await page.waitForTimeout(500);
  assert(/Whisper sulle registrazioni lunghe #quicknotes due:\d{4}-\d{2}-\d{2}/.test(read()), 'la scadenza va nel file, dopo l\'etichetta');
  const soon = page.locator('.column[aria-label="Oggi e domani"]');
  assert((await soon.locator('.act', { hasText: 'Provare il modello' }).count()) === 1, 'la scheda passa nella colonna giusta');

  const withDesc = page.locator('.act', { hasText: 'Provare il modello' }).first();
  await withDesc.hover();
  await withDesc.getByRole('button', { name: /^Dettagli/ }).click();
  await page.locator('.pop .opt', { hasText: 'Descrizione' }).click();
  await page.locator('.pop textarea').fill('Usare la riunione del budget');
  await page.keyboard.press('Control+Enter');
  await page.waitForTimeout(500);
  assert(read().includes('\n    Usare la riunione del budget\n'), 'la descrizione è una riga rientrata');

  const mother = page.locator('.act', { hasText: 'Mandare a' }).first();
  assert((await mother.getByRole('button', { name: /Sotto-azioni: 1 fatte su 3/ }).innerText()).includes('1/3'), 'la madre mostra l\'avanzamento');
  await mother.getByRole('checkbox', { name: /^Mandare/ }).click();
  await page.waitForTimeout(150);
  assert((await mother.getByRole('alert').innerText()).includes('Restano 2 aperte'), 'chiudere una madre con figlie aperte chiede conferma');
  await mother.getByRole('button', { name: 'Completa tutte' }).click();
  await page.waitForTimeout(600);
  const text = read();
  assert(text.includes(`- [x] Mandare a @Giulia la bozza del budget Q4 #lavoro-q4`) && text.includes(`- [x] Confrontare con @Elena le voci del terzo trimestre done:${iso}`), 'Completa tutte chiude madre e figlie con una data');

  // Aggiunta rapida: mai nella nota di oggi. Senza progetto va in "Da smistare"; Invio lascia aperto per la successiva.
  const inbox = join(notes, 'da-smistare.md');
  const readInbox = () => readFileSync(inbox, 'utf8');
  assert((await page.locator('.new input').count()) === 0, 'non c\'è più la barra che scrive nella nota di oggi');
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press('n');
  const qa = page.getByRole('dialog', { name: 'Nuova azione' });
  await qa.getByRole('combobox', { name: 'Testo della nuova azione' }).fill('Nuova azione di prova @Marco !alta entro:domani');
  assert((await qa.locator('.foot').innerText()).includes('Da smistare'), 'il piede dice dove finisce');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  const tmr = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const isoTmr = `${tmr.getFullYear()}-${p(tmr.getMonth() + 1)}-${p(tmr.getDate())}`;
  assert(readInbox().includes(`## Azioni\n- [ ] Nuova azione di prova @Marco prio:alta due:${isoTmr}\n`), 'la nuova azione va in Da smistare con priorità e scadenza');
  assert(!read().includes('Nuova azione di prova'), 'e non nella nota di oggi');
  assert((await qa.getByRole('combobox', { name: 'Testo della nuova azione' }).inputValue()) === '' && (await qa.locator('.added li').count()) === 1, 'il campo si svuota e resta aperto');
  await page.keyboard.press('Escape');
  assert((await qa.count()) === 0, 'Esc chiude l\'aggiunta rapida');
  await page.keyboard.press('n');
  assert((await qa.count()) === 1, 'il tasto N la riapre');
  await page.keyboard.press('Escape');

  // Filtri: il testo di Filtra con #, @, ! e i filtri a scelta multipla del pannello.
  await page.locator('.filterbar input').fill('@Elena');
  await page.waitForTimeout(150);
  const shown = await page.locator('.columns .act').allInnerTexts();
  assert(shown.length > 0 && shown.every((t) => t.includes('Elena')), `@Elena lascia solo le azioni di Elena (${shown.length})`);
  await page.locator('.filterbar input').fill('-@Elena richiamare');
  await page.waitForTimeout(150);
  assert((await page.locator('.columns .act', { hasText: 'Richiamare' }).count()) === 0, 'il - esclude');
  await page.locator('.filterbar input').fill('');
  await page.getByRole('button', { name: /^Filtri/ }).click();
  await page.locator('.fpanel .fchip', { hasText: 'Senza scadenza' }).click();
  await page.waitForTimeout(150);
  const cols = await page.locator('.column').evaluateAll((els) => els.map((c) => [c.getAttribute('aria-label'), c.querySelectorAll('.act').length]));
  assert(cols.every(([name, n]) => name === 'Senza scadenza' || name === 'Fatte' || n === 0), `Scadenza: Senza scadenza svuota le altre colonne (${JSON.stringify(cols)})`);
  assert((await page.locator('.fbtn .badge').innerText()) === '1', 'il pulsante Filtri conta i filtri attivi');
  await page.getByRole('button', { name: 'Salva vista' }).click();
  await page.keyboard.type('Senza data');
  await page.keyboard.press('Enter');
  assert((await page.locator('.view.on', { hasText: 'Senza data' }).count()) === 1, 'la vista salvata compare ed è attiva');
  await page.getByRole('button', { name: 'Togli i filtri' }).click();
  assert((await page.locator('.fbtn .badge').count()) === 0 && (await page.locator('.view.on').count()) === 0, 'Togli i filtri li azzera');
  await page.locator('.view-go', { hasText: 'Senza data' }).click();
  assert((await page.locator('.fbtn .badge').innerText()) === '1', 'la vista salvata rimette i suoi filtri');
  await page.locator('.view-go', { hasText: 'Senza data' }).click();
  await page.getByRole('button', { name: 'Elimina la vista Senza data' }).click();
  await page.getByRole('button', { name: /^Filtri/ }).click();

  // L'editor della nota aperta riceve le modifiche fatte dalla bacheca.
  await page.getByRole('tab', { name: /Oggi/ }).click();
  await page.waitForSelector('.cm-content');
  await page.waitForTimeout(300);
  assert((await page.locator('.cm-content').innerText()).includes('Richiamare @Elena'), 'l\'editor mostra il testo cambiato dalla bacheca');
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('fine prova');
  await page.waitForTimeout(800);
  assert(read().endsWith('fine prova') && read().includes('Richiamare @Elena'), 'scrivendo dopo non si perde nulla');

  await page.getByRole('button', { name: 'Azioni', exact: false }).first().click();
  await page.waitForSelector('.columns');
  await page.waitForTimeout(400);
  await page.getByRole('radio', { name: 'Elenco' }).click();
  await page.waitForTimeout(150);
  assert((await page.locator('.rows .act').count()) > 0, 'la vista Elenco mostra le azioni');
  assert((await page.locator('.list-group[aria-label="In ritardo"] button', { hasText: 'Sposta a domani' }).count()) === 1, 'in Elenco il gruppo In ritardo ha Sposta a domani');
  await page.getByRole('radio', { name: 'Bacheca' }).click();
  await page.waitForSelector('.columns');

  // Il "+" di una colonna apre l'aggiunta rapida con la sua scadenza; raggruppando per progetto, la sua etichetta.
  await page.getByRole('button', { name: 'Aggiungi a Oggi e domani' }).click();
  await page.keyboard.type('Dalla colonna @Marco');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  assert(readInbox().includes(`- [ ] Dalla colonna @Marco due:${iso}\n`), 'il + di Oggi e domani scrive la scadenza di oggi');
  await page.keyboard.press('Escape');
  assert((await page.locator('.column[aria-label="Oggi e domani"] .act', { hasText: 'Dalla colonna' }).count()) === 1, 'la nuova azione compare nella sua colonna');
  assert((await page.getByRole('button', { name: 'Aggiungi a In ritardo' }).count()) === 0, 'In ritardo non ha il +');
  await groupBy('Progetto');
  await page.getByRole('button', { name: 'Aggiungi a #casa' }).click();
  await page.keyboard.type('Dal progetto');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  assert(readInbox().includes('- [ ] Dal progetto #casa\n'), 'il + di un\'etichetta la scrive nel testo');
  await page.keyboard.press('Escape');
  await groupBy('Scadenza');

  // Sposta a domani: tutte le azioni in ritardo, anche in altre note.
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const isoTomorrow = `${tomorrow.getFullYear()}-${p(tomorrow.getMonth() + 1)}-${p(tomorrow.getDate())}`;
  const lateCol = page.locator('.column[aria-label="In ritardo"]');
  const nLate = await lateCol.locator('.act').count();
  await lateCol.getByRole('button', { name: 'Sposta a domani' }).click();
  await page.waitForTimeout(900);
  assert(nLate >= 2 && (await page.locator('.column[aria-label="In ritardo"] .act').count()) === 0, `Sposta a domani svuota In ritardo (${nLate} azioni)`);
  assert(read().includes(`- [ ] Richiamare @Elena per il preventivo della cucina #casa due:${isoTomorrow}`), 'nella nota del giorno la scadenza diventa domani');
  assert(readFileSync(join(dir, 'riunione-budget-q4.md'), 'utf8').includes(`#lavoro-q4 due:${isoTomorrow}`), 'anche nelle altre note');
  assert((await page.locator('.toast').innerText()).includes('spostate a domani'), 'un avviso dice quante azioni sono state spostate');

  // Annulla: l'avviso di Sposta a domani rimette le scadenze com'erano, in tutte le note.
  await page.locator('.toast').getByRole('button', { name: /^Annulla/ }).click();
  await page.waitForTimeout(900);
  assert(!read().includes(`#casa due:${isoTomorrow}`) && (await page.locator('.column[aria-label="In ritardo"] .act').count()) === nLate, 'Annulla rimette le scadenze di prima');
  assert((await page.locator('.toast').innerText()).includes('annullata'), 'e lo dice');

  // Rimanda: dal menu della scheda. Con la sola scadenza si sposta quella.
  const lineBefore = read().match(/- \[ \] Richiamare @Elena[^\n]*/)[0];
  const toMonday = ((8 - now.getDay()) % 7) || 7;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + toMonday);
  const isoMonday = `${monday.getFullYear()}-${p(monday.getMonth() + 1)}-${p(monday.getDate())}`;
  const rim = page.locator('.column[aria-label="In ritardo"] .act', { hasText: 'Richiamare' }).first();
  await rim.hover();
  await rim.getByRole('button', { name: /^Rimanda/ }).click();
  await page.locator('.pop .opt', { hasText: 'Lunedì' }).click();
  await page.waitForTimeout(700);
  assert(read().includes(`Richiamare @Elena per il preventivo della cucina #casa due:${isoMonday}`), 'Rimanda › Lunedì sposta la scadenza al prossimo lunedì');
  // Ctrl Z fuori dall'editor annulla l'ultima modifica.
  await page.locator('h1', { hasText: 'Azioni' }).click();
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(900);
  assert(read().includes(lineBefore), 'Ctrl Z rimette la riga di prima');

  // Raggruppa per persona: una colonna per @persona, poi quelle senza.
  await groupBy('Persona');
  const people = await page.locator('.col-title').allInnerTexts();
  assert(people.includes('@Elena') && people.indexOf('Senza persona') > people.indexOf('@Marco'), `colonne per persona: ${people.join(', ')}`);
  await groupBy('Scadenza');

  // Pagina etichetta: spunta e pillole come in bacheca.
  await page.keyboard.press('Control+k');
  await page.locator('.dialog .field input').fill('#casa');
  await page.waitForTimeout(200);
  await page.locator('.dialog .row', { hasText: '#casa' }).first().click();
  await page.waitForSelector('button:has-text("Colore")');
  await page.waitForTimeout(300);
  const tagAct = page.locator('.act', { hasText: 'Dal progetto' });
  assert((await tagAct.count()) === 1, 'la pagina etichetta mostra le azioni come schede');
  await tagAct.hover();
  await tagAct.getByRole('button', { name: /^Dettagli/ }).click();
  await page.locator('.pop .opt', { hasText: 'Scadenza' }).click();
  await page.locator('.pop .opt', { hasText: 'Domani' }).click();
  await page.waitForTimeout(600);
  assert(readInbox().includes(`- [ ] Dal progetto #casa due:${isoTomorrow}`), 'una pillola nella pagina etichetta scrive nel file');
  assert((await page.locator('.act', { hasText: 'Dal progetto' }).getByRole('button', { name: /^Scadenza domani/ }).count()) === 1, 'e la pagina si aggiorna');
  await page.locator('.act', { hasText: 'Dal progetto' }).getByRole('checkbox').click();
  await page.waitForTimeout(600);
  assert(readInbox().includes(`- [x] Dal progetto #casa due:${isoTomorrow} done:${iso}`), 'la spunta nella pagina etichetta scrive done:');
  assert((await page.locator('.act', { hasText: 'Dal progetto' }).count()) === 0, 'l\'azione fatta esce dalle aperte');
}
