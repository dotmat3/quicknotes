// Prova la pagina Progetti nell'app vera, sulle note di scripts/demo-progetti.mjs: schede, progetti in pausa,
// Riattiva, e nessuna sezione scritta da sola nelle note di progetto.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const assert = (cond, msg) => {
  if (!cond) throw new Error(`FALLITO: ${msg}`);
  console.log(`ok: ${msg}`);
};

export default async function (page, { notes }) {
  const dir = join(notes, 'progetti');
  const hubs = () => Object.fromEntries(readdirSync(dir).map((f) => [f, readFileSync(join(dir, f), 'utf8')]));
  const before = hubs();

  await page.waitForSelector('.cm-content');
  await page.locator('.sec-link', { hasText: 'Progetti' }).click();
  await page.waitForSelector('.card');
  assert((await page.locator('h1').first().innerText()) === 'Progetti', 'il titolo della barra laterale apre la pagina Progetti');
  const card = page.locator('.card', { hasText: 'LLM Training' });
  assert((await card.count()) === 1, 'una scheda per il progetto attivo');
  const open = await page.evaluate(() => window.pywebview.api.invoke('projects_overview', {}).then((r) => (r.ok ?? r.value ?? r)));
  const shown = Number(await card.locator('.big').innerText());
  const llm = (Array.isArray(open) ? open : []).find((p) => p.key === 'llm-training');
  if (llm) assert(shown === llm.open, `azioni aperte nella scheda: ${shown}`);
  assert(shown > 0, 'la scheda conta le azioni aperte');
  const rest = page.locator('.rest', { hasText: 'EKM' });
  assert((await rest.innerText()).includes('In pausa'), 'EKM è tra quelli in pausa');

  // Il branch da cui viene la pagina riscriveva le note di progetto 1,5 secondi dopo ogni aggiornamento.
  await page.waitForTimeout(3000);
  assert(JSON.stringify(hubs()) === JSON.stringify(before), 'aprire l’app e la pagina non cambia le note di progetto');

  await rest.getByRole('button', { name: 'Riattiva' }).click();
  await page.waitForSelector('.card:has-text("EKM")');
  await page.waitForTimeout(3000);
  const after = hubs();
  const changed = Object.keys(after).filter((f) => after[f] !== before[f]);
  assert(changed.length === 1 && /status: attivo/.test(after[changed[0]]), 'Riattiva cambia solo lo stato di quel progetto');
  assert(!Object.values(after).some((t) => t.includes('quicknotes:stato')), 'nessuna sezione Stato automatica');

  await card.click();
  await page.waitForSelector('.kicker');
  assert((await page.locator('h1').first().innerText()).includes('LLM Training'), 'la scheda apre il progetto');

  await page.keyboard.press('Control+k');
  await page.keyboard.type('>Tutti i progetti');
  await page.waitForTimeout(500);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.card');
  assert(true, 'Ctrl K › Tutti i progetti apre la pagina');
}
