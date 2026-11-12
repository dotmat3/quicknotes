<script>
  import { onDestroy } from 'svelte';
  import { call, listen } from '../api.js';
  import { board, setProjectStatus } from '../state/actions.svelte.js';
  import { app, tagColor } from '../state/app.svelte.js';
  import { openPage } from '../state/layout.svelte.js';
  import { isoToday } from '../note/editor/rules.js';
  import Icon from '../shell/Icon.svelte';

  // Tutti i progetti: una scheda per progetto attivo, poi quelli in pausa o chiusi. I numeri sono gli stessi della
  // sezione Stato degli hub e dello strumento MCP list_projects (views.projects_overview).
  let list = $state(null);

  async function load() {
    list = await call('projects_overview', {}, []);
  }
  $effect(() => {
    board.version;
    load();
  });
  const off = listen('index-updated', load);
  onDestroy(() => off.then((f) => f()));

  const live = $derived((list ?? []).filter((p) => p.status === 'attivo'));
  const resting = $derived((list ?? []).filter((p) => p.status !== 'attivo'));
  const totals = $derived(live.reduce((t, p) => ({ open: t.open + p.open, done: t.done + p.done_week, late: t.late + p.late }), { open: 0, done: 0, late: 0 }));

  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const summary = $derived(
    [
      plural(live.length, 'attivo', 'attivi'),
      resting.filter((p) => p.status === 'pausa').length ? `${resting.filter((p) => p.status === 'pausa').length} in pausa` : '',
      resting.filter((p) => p.status === 'chiuso').length ? plural(resting.filter((p) => p.status === 'chiuso').length, 'chiuso', 'chiusi') : '',
      plural(totals.open, 'azione aperta', 'azioni aperte'),
      totals.late ? `${totals.late} in ritardo` : '',
      `${plural(totals.done, 'fatta', 'fatte')} negli ultimi 7 giorni`,
    ]
      .filter(Boolean)
      .join(' · '),
  );

  function ago(day) {
    if (!day) return '';
    const days = Math.round((Date.parse(isoToday()) - Date.parse(day)) / 864e5);
    if (days <= 0) return 'oggi';
    if (days === 1) return 'ieri';
    if (days < 30) return `${days} giorni fa`;
    return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
  }

  // Le aree nella barra: la prima piena, le altre via via più tenui; senza aree, una barra sola.
  const OPACITY = [1, 0.62, 0.4, 0.26, 0.16];
  function segments(p) {
    const parts = Object.entries(p.open_by_area).filter(([, n]) => n);
    return parts.length ? parts.map(([a, n], i) => ({ a, n, o: OPACITY[Math.min(i, OPACITY.length - 1)] })) : [];
  }
  const areaLabel = (p) => {
    const parts = Object.entries(p.open_by_area).filter(([, n]) => n);
    return parts.length ? parts.map(([a, n]) => `${a || 'senza area'} ${n}`).join(' · ') : p.open ? 'Senza aree' : 'Niente di aperto';
  };
  const week = (p) => p.activity.slice(-7);

  const newProject = () => Object.assign(app, { side: 'open', newProject: true });
  const open = (p) => openPage(`project:${p.key}`, p.title);
</script>

{#if list}
  <div class="head">
    <div class="titles">
      <h1>Progetti</h1>
      <div class="sum">{summary}</div>
    </div>
    <button class="btn primary" onclick={newProject}><Icon name="plus" size={14} />Nuovo progetto</button>
  </div>

  {#if !list.length}
    <p class="empty">Nessun progetto. Un progetto è una nota in <span class="mono">progetti/</span> con le sue azioni, aree e decisioni: «Nuovo progetto» la crea.</p>
  {/if}

  <div class="grid">
    {#each live as p (p.key)}
      {@const c = tagColor(p.key)}
      <button class="card" style="--pc:{c}" onclick={() => open(p)}>
        <span class="top">
          <span class="tile" aria-hidden="true"><Icon name="folder" size={17} style="stroke-width:1.7;fill:color-mix(in srgb, var(--pc) 25%, transparent)" /></span>
          <span class="name">{p.title}</span>
          {#if p.last_activity}<span class="when" title="Ultima attività">{ago(p.last_activity)}</span>{/if}
        </span>
        <span class="counts">
          <span class="big">{p.open}</span><span class="unit">{p.open === 1 ? 'aperta' : 'aperte'}</span>
          <span class="grow"></span>
          {#if p.late}<span class="pill late">{p.late} in ritardo</span>{/if}
          {#if p.waiting}<span class="pill wait">{p.waiting} in attesa</span>{/if}
        </span>
        <span class="areas">
          <span class="bar" aria-hidden="true">
            {#each segments(p) as s (s.a)}<span style="flex:{s.n} 1 0;opacity:{s.o}"></span>{/each}
          </span>
          <span class="alabel">{areaLabel(p)}</span>
        </span>
        <span class="foot">
          <Icon name="check" size={13} style="color:var(--pc);stroke-width:2.4" />
          <span class="grow">{plural(p.done_week, 'fatta', 'fatte')} in 7 giorni</span>
          <span class="spark" aria-hidden="true">
            {#each week(p) as v, i (i)}<span style="height:{v ? 4 + Math.min(v, 4) * 2.5 : 2}px;opacity:{v ? 0.9 : 0.25}"></span>{/each}
          </span>
        </span>
      </button>
    {/each}
  </div>

  {#if resting.length}
    <h2>In pausa o chiusi <span class="mono n">{resting.length}</span></h2>
    <div class="grid">
      {#each resting as p (p.key)}
        <div class="rest" style="--pc:{tagColor(p.key)}">
          <span class="tile small" aria-hidden="true"><Icon name="folder" size={15} style="stroke-width:1.7" /></span>
          <button class="rest-link" onclick={() => open(p)}>
            <span class="rname">{p.title}</span>
            <span class="rsub">{p.status === 'pausa' ? 'In pausa' : 'Chiuso'}{p.open ? ` · ${plural(p.open, 'aperta', 'aperte')}` : ''}{p.last_activity ? ` · ultima attività ${ago(p.last_activity)}` : ''}</span>
          </button>
          <button class="btn small" onclick={() => setProjectStatus(p.key, 'attivo')}>Riattiva</button>
        </div>
      {/each}
    </div>
  {/if}
{/if}

<style>
  .head { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px 20px; margin-bottom: 22px; }
  .titles { flex: 1 1 280px; }
  .sum { margin-top: 4px; font-size: 13.5px; color: var(--subtle); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; }
  .card { display: flex; flex-direction: column; gap: 14px; padding: 16px 16px 14px; border-radius: 12px; border: 1px solid var(--border); background: var(--card); color: var(--text2); text-align: left; }
  .card:hover { border-color: var(--border3); }
  .top { display: flex; align-items: center; gap: 10px; }
  .tile { flex: none; width: 34px; height: 34px; border-radius: 9px; display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--pc) 18%, transparent); color: var(--pc); }
  .tile.small { width: 28px; height: 28px; border-radius: 8px; opacity: 0.7; }
  .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; font-weight: 600; color: var(--text); }
  .when { flex: none; font-size: 11.5px; color: var(--subtle); }
  .counts { display: flex; align-items: baseline; gap: 7px; }
  .big { font-size: 30px; font-weight: 600; line-height: 1; color: var(--text); font-variant-numeric: tabular-nums; }
  .unit { font-size: 13px; color: var(--subtle); }
  .grow { flex: 1; min-width: 0; }
  .pill { align-self: center; height: 22px; padding: 0 8px; border-radius: 999px; font-size: 11.5px; display: flex; align-items: center; }
  .pill.late { background: color-mix(in srgb, var(--late) 14%, transparent); color: var(--late); }
  .pill.wait { background: color-mix(in srgb, var(--person) 14%, transparent); color: var(--person); }
  .areas { display: flex; flex-direction: column; gap: 7px; }
  .bar { display: flex; gap: 2px; height: 6px; border-radius: 3px; overflow: hidden; background: var(--border); }
  .bar span { background: var(--pc); }
  .alabel { font-size: 12px; color: var(--subtle); }
  .foot { display: flex; align-items: center; gap: 8px; padding-top: 12px; border-top: 1px solid var(--border); font-size: 12px; color: var(--subtle); }
  .spark { display: flex; align-items: flex-end; gap: 2px; height: 14px; }
  .spark span { width: 4px; border-radius: 1px; background: var(--pc); }
  h2 { margin: 30px 0 12px; font-size: 15px; font-weight: 600; }
  .n { font-size: 12px; font-weight: 400; color: var(--subtle); }
  .rest { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 12px; border: 1px dashed var(--border2); }
  .rest-link { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; padding: 0; border: 0; background: transparent; color: var(--muted); text-align: left; }
  .rname { font-weight: 500; }
  .rsub { font-size: 11.5px; color: var(--subtle); }
  .btn.small { height: 28px; padding: 0 10px; font-size: 12px; }
  .empty { margin: 0 0 16px; font-size: 13.5px; color: var(--subtle); }
</style>
