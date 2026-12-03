<!-- La pantalla: a la izquierda la busqueda y la lista (del total mas barato al mas caro, o los
     recomendados primero: bueno, bonito, barato), a la derecha el mapa con un pin por aviso. En el telefono el mapa va arriba y la lista abajo.
     Tocar un aviso lo marca en el mapa; tocar un pin lleva la lista hasta ese aviso. -->
<script lang="ts">
  import { ArrowDownWideNarrow, Bell, BellPlus, Sparkles } from "@lucide/svelte";
  import { onMount } from "svelte";
  import { ago } from "../shared/describe.ts";
  import { applyFilters } from "../shared/filters.ts";
  import { pesos } from "../shared/money.ts";
  import { problem, SITE_NAME } from "../shared/query.ts";
  import { recommend } from "../shared/score.ts";
  import AlertsPanel from "./components/AlertsPanel.svelte";
  import ListingRow from "./components/ListingRow.svelte";
  import MapView from "./components/MapView.svelte";
  import SearchForm from "./components/SearchForm.svelte";
  import type { SiteId } from "../shared/types.ts";
  import { alerts } from "./lib/alerts.svelte";
  import { query, remember, run, search, select, selection } from "./lib/state.svelte";

  const filtered = $derived(run.result ? applyFilters(run.result.listings, query) : []);
  /** Con "Recomendados", cada aviso con su puntaje y sus motivos, del mejor al peor. */
  const picks = $derived(query.sort === "best" ? recommend(filtered) : null);
  const list = $derived(picks ? picks.map((x) => x.p) : filtered);
  const cheapest = $derived(filtered[0]?.id ?? null);
  const hidden = $derived(run.result ? run.result.listings.length - list.length : 0);
  const unmapped = $derived(list.filter((p) => p.lat == null).length);
  const errors = $derived(run.result?.sites.filter((s) => s.error) ?? []);
  const missing = $derived(run.result?.sites.filter((s) => s.missing?.length) ?? []);
  /** Cuantos de los que se ven (zona y filtros) vienen de un sitio, contando los repetidos en otro. */
  const shown = (site: SiteId) => list.filter((p) => p.site === site || p.also.some((a) => a.site === site)).length;

  let panel: HTMLElement;

  // Un pin tocado en el mapa: la lista va hasta su aviso.
  $effect(() => {
    if (!selection.id || selection.from !== "map") return;
    const row = panel.querySelector<HTMLElement>(`[data-id="${CSS.escape(selection.id)}"]`);
    row?.scrollIntoView({ behavior: "smooth", block: "center" });
  });

  // Si la pagina se abre con una busqueda en la URL, se corre (el servidor la tiene guardada un rato).
  onMount(() => {
    if (location.hash && !problem(query)) search();
  });
</script>

<div class="app">
  <aside class="panel" bind:this={panel}>
    <header class="top">
      <h1>Rent <span class="dim">alquileres al menor total</span></h1>
      <button class="btn bell" onclick={() => (alerts.open = true)}><Bell size={15} /> Alertas</button>
    </header>

    <SearchForm />

    {#if run.busy}
      <section class="progress" aria-live="polite">
        {#each query.sites as s (s)}
          {@const p = run.progress[s]}
          <div class="site">
            <span>{SITE_NAME[s]}</span>
            <span class="dim">{p ? `${p.area} · ${p.done}/${p.total}` : "esperando…"}</span>
            <div class="bar"><div style:width="{p ? (p.done / p.total) * 100 : 4}%"></div></div>
          </div>
        {/each}
        <p class="dim small">Leo cada sitio como una persona, de a una página: puede tardar un minuto.</p>
      </section>
    {/if}

    {#if run.error}
      <p class="notice bad">{run.error}</p>
    {/if}

    {#if run.result}
      {@const r = run.result}
      <section class="summary">
        <div>
          <strong>{list.length} {list.length === 1 ? "departamento" : "departamentos"}</strong>
          {#if filtered.length}<span class="muted"> · desde {pesos(filtered[0].total)}</span>{/if}
        </div>
        <div class="dim small">
          Total = alquiler + expensas + otros cargos. Dólar {r.usd.source.replace("dólar ", "")} a {pesos(r.usd.rate)} · {r.complete ? `buscado ${ago(r.at)}` : "siguen llegando avisos…"}
        </div>
        <button class="btn notify" onclick={() => (alerts.open = true)}><BellPlus size={15} /> Avisarme por WhatsApp</button>
        <div class="counts">
          {#each r.sites as s (s.site)}
            {@const n = shown(s.site)}
            <span class="pill" class:ok={!s.error && n > 0} class:warn={!!s.error} title="{SITE_NAME[s.site]} encontró {s.count}; se ven {n}">
              {SITE_NAME[s.site]} {s.done ? n : `${n}…`}
            </span>
          {/each}
        </div>
        {#each errors as s (s.site)}
          <p class="notice warn">{s.error}</p>
        {/each}
        {#each missing as s (s.site)}
          <p class="dim small">{SITE_NAME[s.site]} no tiene {s.missing.join(", ")}.</p>
        {/each}
        {#if hidden > 0}
          <p class="dim small">
            Se encontraron {r.listings.length}; {hidden} {hidden === 1 ? "queda afuera" : "quedan afuera"} {query.zone ? "de la zona o por los filtros" : "por los filtros"}.
          </p>
        {/if}
        {#if unmapped > 0}
          <p class="dim small">{unmapped} sin ubicación exacta: están en la lista pero no en el mapa.</p>
        {/if}
      </section>

      {#if list.length > 1}
        <div class="order chips" role="group" aria-label="Orden">
          <button class="chip" class:on={query.sort === "price"} onclick={() => ((query.sort = "price"), remember())}>
            <ArrowDownWideNarrow size={14} /> Más baratos
          </button>
          <button class="chip" class:on={query.sort === "best"} onclick={() => ((query.sort = "best"), remember())}>
            <Sparkles size={14} /> Recomendados
          </button>
        </div>
        {#if picks}
          <p class="dim small">
            Bueno, bonito, barato: pesa el total, lo que rinde cada peso por m², el tamaño y el lugar (subte o tren cerca, una avenida a
            pocas cuadras, Capital, la zona), contra el resto de esta búsqueda.
          </p>
        {/if}
      {/if}

      <section class="list">
        {#each list as p, i (p.id)}
          <ListingRow {p} usd={r.usd.rate} cheapest={p.id === cheapest} pick={picks?.[i] ?? null} selected={selection.id === p.id} onpick={() => select(p.id, "list")} />
        {:else}
          <p class="empty">Ningún aviso cumple los filtros. Probá subir el total máximo o sacar algún filtro.</p>
        {/each}
      </section>
    {:else if !run.busy}
      <section class="empty">
        <p>Elegí uno o más barrios y tocá <strong>Buscar</strong>, o dibujá una zona en el mapa.</p>
        <p class="dim">
          Rent busca en MercadoLibre, Zonaprop y Argenprop, junta el mismo departamento publicado en varios sitios y los ordena por lo
          que pagás por mes: alquiler + expensas.
        </p>
      </section>
    {/if}
  </aside>

  <main class="mapbox">
    <MapView {list} />
  </main>
</div>

{#if alerts.open}
  <AlertsPanel />
{/if}

<style>
  .app {
    display: grid;
    grid-template-columns: minmax(380px, 480px) 1fr;
    height: 100dvh;
  }

  .panel {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 16px;
    overflow-y: auto;
    border-right: 1px solid var(--line);
    background: var(--bg);
  }

  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  h1 {
    margin: 0;
    font-size: 18px;
  }

  h1 .dim {
    font-size: 12px;
    font-weight: 400;
  }

  .bell {
    min-height: 34px;
    padding: 0 12px;
    font-size: 12.5px;
  }

  .notify {
    align-self: flex-start;
    min-height: 34px;
    padding: 0 12px;
    font-size: 12.5px;
  }

  .progress {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .site {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 2px 10px;
    font-size: 12.5px;
  }

  .site .dim {
    text-align: right;
  }

  .bar {
    grid-column: 1 / -1;
    height: 5px;
    border-radius: 999px;
    background: var(--panel-2);
    overflow: hidden;
  }

  .bar div {
    height: 100%;
    background: var(--accent);
    transition: width 0.3s;
  }

  .small {
    margin: 0;
    font-size: 12px;
  }

  .summary {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .summary .notice {
    margin: 0;
  }

  .counts {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-bottom: 24px;
  }

  .empty {
    color: var(--text-2);
    line-height: 1.6;
  }

  .empty p {
    margin: 0 0 8px;
  }

  .mapbox {
    position: relative;
    min-width: 0;
  }

  @media (max-width: 820px) {
    .app {
      grid-template-columns: 1fr;
      grid-template-rows: 40dvh 1fr;
    }

    .mapbox {
      grid-row: 1;
      border-bottom: 1px solid var(--line);
    }

    .panel {
      grid-row: 2;
      border-right: 0;
      padding: 14px 12px;
    }
  }
</style>
