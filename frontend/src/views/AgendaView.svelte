<script>
  import { onDestroy } from 'svelte';
  import { call, listen } from '../api.js';
  import { board } from '../state/actions.svelte.js';
  import { app, savePrefs } from '../state/app.svelte.js';
  import { AGENDA_FILTERS, emptyFilters } from '../state/actionQuery.js';
  import { openPage } from '../state/layout.svelte.js';
  import ActionItem from './ActionItem.svelte';
  import DetailPopover from './DetailPopover.svelte';
  import Icon from '../shell/Icon.svelte';

  // Cosa fare adesso, ridotta: una linea del tempo con in ritardo, oggi e in corso; a lato attese e domande;
  // sotto, i rimandi a quelle dei prossimi 7 giorni (in Azioni) e da smistare (in Revisione).
  // Ogni azione compare nella prima sezione in cui rientra; i progetti in pausa restano fuori.
  let data = $state(null);
  let popover = $state(null);

  async function load() {
    data = await call('agenda', { project: null }, { sections: [], projects: [], open: 0, title: '' });
  }
  // Si ricarica dopo ogni modifica (la bacheca cresce di versione) e quando cambia un file.
  $effect(() => {
    board.version;
    load();
  });
  const off = listen('index-updated', load);
  onDestroy(() => off.then((f) => f()));

  const HINTS = {
    late: 'Scadenza passata.',
    today: 'Scadono oggi o pianificate fino a oggi (scheduled:).',
    doing: 'Iniziate e non ancora chiuse.',
    waiting: 'Quelle ferme da più di 7 giorni sono segnate.',
    question: 'Domande aperte e decisioni da prendere.',
  };
  const LINK_HINTS = {
    late: 'tutte quelle con la scadenza passata',
    today: 'tutte quelle che scadono oggi o pianificate fino a oggi',
    doing: 'tutte quelle in corso',
    next: 'tutte quelle con scadenza o scheduled: nei prossimi 7 giorni',
  };
  const byKey = $derived(Object.fromEntries((data?.sections ?? []).map((s) => [s.key, s])));
  const items = (s) => s?.groups.flatMap((g) => g.items) ?? [];
  const line = $derived(['late', 'today', 'doing'].map((k) => byKey[k]).filter((s) => s?.count));
  const side = $derived(['waiting', 'question'].map((k) => byKey[k]).filter((s) => s?.count));
  const next = $derived(byKey.next?.count ?? 0);
  const inbox = $derived(byKey.inbox?.count ?? 0);
  const empty = $derived(data && !line.length && !side.length && !next && !inbox);

  // Agenda mostra ogni azione una volta sola; Azioni, con il filtro della sezione, le mostra tutte.
  function showInActions(key) {
    app.actF = { ...emptyFilters(), ...structuredClone(AGENDA_FILTERS[key]), projects: [] };
    Object.assign(app, { actQ: '', actFilter: 'aperte' });
    savePrefs();
    openPage('view:actions');
  }

  function openPopover(e, item, kind, index) {
    const r = e.currentTarget.getBoundingClientRect();
    const key = `${item.note_id}:${item.line}:${kind}:${index}`;
    popover = popover?.key === key ? null : { key, item, kind, index, anchor: { left: r.left, top: r.top, bottom: r.bottom } };
  }
</script>

<div class="head">
  <div class="kicker">Agenda</div>
  <h1>{data?.title || 'Oggi'}</h1>
</div>

{#if empty}
  <div class="none">Niente da fare adesso. Le azioni con <span class="mono">scheduled:</span> o una scadenza compariranno qui.</div>
{:else if data}
  <div class="cols">
    <div class="line">
      {#if line.length}<span class="rail" aria-hidden="true"></span>{/if}
      {#each line as s (s.key)}
        <section class="sec" aria-label={s.title}>
          <span class="mark {s.key}" aria-hidden="true"></span>
          <div class="sec-head">
            <span class="sec-title" class:late={s.key === 'late'} title={HINTS[s.key]}>{s.title}</span>
            <span class="mono n">{s.count}</span>
            <span class="grow"></span>
            {#if AGENDA_FILTERS[s.key]}
              <button class="to-actions" onclick={() => showInActions(s.key)} aria-label="{s.title}: tutte in Azioni" title="Apri Azioni con {LINK_HINTS[s.key]}">Tutte in Azioni<Icon name="right" size={11} /></button>
            {/if}
          </div>
          {#each items(s) as item (`${item.note_id}:${item.line}`)}
            <ActionItem {item} quick="agenda" pop={openPopover} popKey={popover?.key} />
          {/each}
        </section>
      {:else}
        <div class="quiet">Niente in ritardo, per oggi o in corso.</div>
      {/each}
    </div>

    {#if side.length || next || inbox}
      <aside class="side" aria-label="Fuori da oggi">
        {#each side as s (s.key)}
          <div class="box">
            <div class="box-head" title={HINTS[s.key]}>
              <span class="dot {s.key}" aria-hidden="true"></span>
              <span class="box-title">{s.title}</span>
              <span class="mono n">{s.count}</span>
            </div>
            {#each items(s) as item (`${item.note_id}:${item.line}`)}
              <ActionItem {item} quick="agenda" pop={openPopover} popKey={popover?.key} />
            {/each}
          </div>
        {/each}
        {#if next}
          <button class="more" onclick={() => showInActions('next')} title="Apri Azioni con {LINK_HINTS.next}"><span class="grow">{next} nei prossimi 7 giorni</span><span class="to">in Azioni →</span></button>
        {/if}
        {#if inbox}
          <button class="more" onclick={() => openPage('view:review')}><span class="grow">{inbox} da smistare</span><span class="to">in Revisione →</span></button>
        {/if}
      </aside>
    {/if}
  </div>
{/if}

{#if popover}
  {#key popover.key}
    <DetailPopover item={popover.item} kind={popover.kind} index={popover.index} anchor={popover.anchor} close={() => (popover = null)} />
  {/key}
{/if}

<style>
  .head { margin-bottom: 26px; }
  .kicker { font-size: 12.5px; color: var(--subtle); }
  .cols { display: flex; flex-wrap: wrap; gap: 32px; align-items: flex-start; }
  .grow { flex: 1; }
  .n { font-size: 12px; color: var(--subtle); }

  /* La linea del tempo: una riga verticale con un segno per sezione. */
  .line { flex: 999 1 440px; min-width: 0; position: relative; padding-left: 30px; }
  .rail { position: absolute; left: 8px; top: 10px; bottom: 14px; width: 2px; border-radius: 1px; background: var(--border2); }
  .sec { position: relative; }
  .sec + .sec { margin-top: 22px; }
  .mark { position: absolute; left: -28px; top: 4px; width: 14px; height: 14px; box-sizing: border-box; border-radius: 50%; border: 2px solid var(--accent); background: var(--surface); }
  .mark.late { border-color: var(--late); }
  .mark.today { left: -29px; top: 3px; width: 16px; height: 16px; border: 0; background: var(--accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 18%, var(--surface)); }
  .mark.doing { background: linear-gradient(90deg, var(--accent) 50%, var(--surface) 50%); }
  .sec-head { display: flex; align-items: center; gap: 8px; margin-bottom: 2px; }
  .sec-title { font-size: 14px; font-weight: 600; }
  .sec-title.late { color: var(--late); }
  .to-actions { flex: none; display: flex; align-items: center; gap: 4px; height: 22px; padding: 0 6px 0 8px; border: 0; border-radius: 6px; background: transparent; color: var(--subtle); font-size: 12px; }
  .to-actions:hover { background: var(--hover); color: var(--text); }
  .line :global(.act) { padding: 9px 12px; margin-left: -12px; border-radius: 10px; }
  .line :global(.act:hover) { background: color-mix(in srgb, var(--hover) 45%, var(--surface)); }
  .quiet { padding: 8px 0; color: var(--subtle); font-size: 14px; }

  /* A lato: attese e domande in riquadri, poi i rimandi alle altre viste. */
  .side { flex: 1 1 260px; max-width: 320px; display: flex; flex-direction: column; gap: 12px; }
  .box { border: 1px solid var(--border); border-radius: 12px; background: var(--card); overflow: hidden; }
  .box-head { display: flex; align-items: center; gap: 8px; padding: 12px 14px 4px; }
  .box-title { flex: 1; font-size: 13.5px; font-weight: 600; }
  .dot { width: 8px; height: 8px; border-radius: 50%; }
  .dot.waiting { background: var(--person); }
  .dot.question { background: var(--dec); }
  .box :global(.act) { padding: 9px 14px 10px; }
  .box :global(.act + .act) { border-top: 1px solid var(--border); }
  .box :global(.act .head) { gap: 10px; }
  .box :global(.act .text) { font-size: 13.5px; line-height: 1.5; }
  .more { display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 14px; border: 1px dashed var(--border3); border-radius: 12px; background: transparent; color: var(--muted); font-size: 13px; text-align: left; }
  .more:hover { background: var(--hover); color: var(--text); }
  .to { font-size: 12px; color: var(--subtle); }
  .none { padding: 48px 0; text-align: center; color: var(--subtle); }
</style>
