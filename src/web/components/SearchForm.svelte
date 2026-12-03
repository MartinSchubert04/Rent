<!-- La busqueda: barrios, ambientes, cochera, total maximo y m² minimo, y en "Más opciones" los
     temporarios, los avisos sin expensas y los sitios. Barrios, ambientes, cochera y sitios se le
     piden a los sitios (hace falta Buscar); el resto filtra lo que ya vino, al instante. -->
<script lang="ts">
  import { ChevronDown, LoaderCircle, Search, Trash2 } from "@lucide/svelte";
  import { areasIn, place } from "../../shared/places.ts";
  import { problem, SITE_IDS, SITE_NAME } from "../../shared/query.ts";
  import type { SiteId } from "../../shared/types.ts";
  import { clearZone, query, remember, run, search, stale } from "../lib/state.svelte";
  import AreaPicker from "./AreaPicker.svelte";
  import MoneyField from "./MoneyField.svelte";

  const ROOMS = [
    { n: 1, label: "Mono" },
    { n: 2, label: "2" },
    { n: 3, label: "3" },
    { n: 4, label: "4+" },
  ];

  let more = $state(false);
  const missing = $derived(problem(query));
  const again = $derived(run.result != null && stale());
  /** Cuantos lugares toca la zona dibujada (pueden ser mas que los que se buscan uno por uno). */
  const touched = $derived(query.zone ? areasIn(query.zone).length : 0);

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v].sort());

  function go(e: SubmitEvent) {
    e.preventDefault();
    if (!missing && !run.busy) search();
  }

  $effect(() => {
    // Los filtros que no piden nada nuevo quedan guardados igual (URL y localStorage).
    void [query.minTotal, query.maxTotal, query.minM2, query.maxM2, query.temporary, query.unknownExpenses, query.zone];
    remember();
  });
</script>

<form class="form" onsubmit={go}>
  {#if query.zone}
    <div class="zone">
      <span><strong>Zona dibujada</strong> <span class="dim">· {query.areas.map((a) => place(a)?.name ?? a).join(", ")}</span></span>
      <button type="button" class="btn" onclick={clearZone}><Trash2 size={14} /> Borrar</button>
    </div>
    {#if touched > query.areas.length}
      <p class="dim note">
        Toca {touched} lugares: Zonaprop busca en toda la zona; MercadoLibre y Argenprop, en los {query.areas.length} que más cubre.
      </p>
    {/if}
  {:else}
    <AreaPicker bind:areas={query.areas} />
  {/if}

  <div class="line">
    <span class="lbl">Ambientes</span>
    <div class="chips">
      {#each ROOMS as r (r.n)}
        <button type="button" class="chip" class:on={query.rooms.includes(r.n)} onclick={() => (query.rooms = toggle(query.rooms, r.n))}>
          {r.label}
        </button>
      {/each}
    </div>
  </div>

  <label class="opt">
    <span>Solo con cochera</span>
    <input type="checkbox" class="switch" bind:checked={query.garage} />
  </label>

  <div class="pair">
    <MoneyField bind:value={query.minTotal} label="Total mínimo por mes" placeholder="Sin piso" prefix="$" />
    <MoneyField bind:value={query.maxTotal} label="Total máximo por mes" placeholder="Sin límite" prefix="$" />
  </div>
  <div class="pair">
    <MoneyField bind:value={query.minM2} label="m² mínimos" placeholder="Cualquiera" />
    <MoneyField bind:value={query.maxM2} label="m² máximos" placeholder="Cualquiera" />
  </div>

  <button type="button" class="more" aria-expanded={more} onclick={() => (more = !more)}>
    Más opciones <ChevronDown size={15} class={more ? "flip" : ""} />
  </button>
  {#if more}
    <div class="options">
      <label class="opt">
        <span>Incluir temporarios <span class="dim">(por día o por semana)</span></span>
        <input type="checkbox" class="switch" bind:checked={query.temporary} />
      </label>
      <label class="opt">
        <span>Incluir avisos sin expensas informadas</span>
        <input type="checkbox" class="switch" bind:checked={query.unknownExpenses} />
      </label>
      <div class="line">
        <span class="lbl">Sitios</span>
        <div class="chips">
          {#each SITE_IDS as s (s)}
            <button type="button" class="chip" class:on={query.sites.includes(s)} onclick={() => (query.sites = toggle<SiteId>(query.sites, s))}>
              {SITE_NAME[s]}
            </button>
          {/each}
        </div>
      </div>
    </div>
  {/if}

  <button class="btn primary go" disabled={!!missing || run.busy} title={missing ?? ""}>
    {#if run.busy}
      <LoaderCircle size={17} class="spin" /> Buscando…
    {:else}
      <Search size={17} /> {again ? "Buscar de nuevo" : "Buscar"}
    {/if}
  </button>
  {#if missing && (query.areas.length || run.result)}
    <p class="hint">{missing}</p>
  {:else if again}
    <p class="hint">Cambiaste barrios, ambientes, cochera o sitios: tocá Buscar para traer esos avisos.</p>
  {/if}
</form>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .zone {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 44px;
    padding: 6px 6px 6px 12px;
    border: 1px solid var(--accent);
    border-radius: 12px;
    font-size: 12.5px;
  }

  .note {
    margin: -4px 0 0;
    font-size: 12px;
  }

  .zone .btn {
    min-height: 32px;
    padding: 0 10px;
    flex: none;
  }

  .line {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 12px;
  }

  .lbl {
    font-size: 12px;
    color: var(--text-2);
    min-width: 76px;
  }

  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }

  .more {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    align-self: flex-start;
    min-height: 32px;
    color: var(--text-2);
    font-size: 12.5px;
  }

  .more:hover {
    color: var(--text);
  }

  .more :global(.flip) {
    transform: rotate(180deg);
  }

  .options {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--panel);
  }

  .opt {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 13px;
    cursor: pointer;
  }

  .go {
    min-height: 44px;
  }

  .hint {
    margin: -4px 2px 0;
    font-size: 12px;
    color: var(--text-3);
  }
</style>
