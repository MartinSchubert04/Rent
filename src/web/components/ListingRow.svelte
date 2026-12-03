<!-- Un aviso en la lista: la foto, el total grande (lo mismo que dice su pin en el mapa), el desglose
     que lo suma, los datos, la direccion y los sitios donde esta publicado. Con "Recomendados", su
     puntaje (0 a 100) y por que. Tocarlo lo marca en el
     mapa; los sitios se abren en otra pestaña. -->
<script lang="ts">
  import { ExternalLink, House, MapPinOff } from "@lucide/svelte";
  import type { Pick } from "../../shared/score.ts";
  import { breakdown, specs } from "../../shared/describe.ts";
  import { pesos } from "../../shared/money.ts";
  import { SITE_NAME } from "../../shared/query.ts";
  import type { Priced } from "../../shared/types.ts";

  let {
    p,
    usd,
    cheapest,
    pick,
    selected,
    onpick,
  }: { p: Priced; usd: number; cheapest: boolean; pick: Pick | null; selected: boolean; onpick: () => void } = $props();

  const parts = $derived(breakdown(p, usd));
  let broken = $state(false);
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
<article class="row" class:selected data-id={p.id} tabindex="0" onclick={onpick} onkeydown={(e) => e.key === "Enter" && onpick()}>
  <div class="photo">
    {#if p.photos.length && !broken}
      <img src={p.photos[0]} alt="" loading="lazy" referrerpolicy="no-referrer" onerror={() => (broken = true)} />
    {:else}
      <House size={26} />
    {/if}
    {#if cheapest}<span class="pill best">Más barato</span>{/if}
  </div>

  <div class="body">
    <div class="total num">
      {pesos(p.total)}<span class="dim"> /mes</span>
      {#if pick}<span class="score" title="Puntaje de recomendación, de 0 a 100">{pick.score}</span>{/if}
    </div>
    {#if pick?.why.length}
      <ul class="why">
        {#each pick.why.slice(0, 3) as w (w)}<li>{w}</li>{/each}
      </ul>
    {/if}
    <div class="parts num">
      {#each parts as part, i (part.label)}
        {#if i > 0}<span class="dim">{" + "}</span>{/if}
        <span class="part"><span class="muted">{part.label}</span>{` ${part.value}`}{#if part.ars}<span class="dim">{` (${part.ars})`}</span>{/if}</span>
      {/each}
      {#if !p.expenses}<span class="warn">{" · expensas no informadas"}</span>{/if}
    </div>
    {#if specs(p)}<div class="specs">{specs(p)}</div>{/if}
    <div class="addr muted" title={p.title}>
      {#if p.lat == null}<MapPinOff size={12} />{/if}
      {p.address || p.title}{#if p.area}<span class="dim">{` · ${p.area}`}</span>{/if}
    </div>
    <div class="sites">
      <a class="pill" href={p.url} target="_blank" rel="noopener noreferrer" onclick={(e) => e.stopPropagation()}>
        {SITE_NAME[p.site]} <ExternalLink size={11} />
      </a>
      {#each p.also as a (a.url)}
        <a class="pill" href={a.url} target="_blank" rel="noopener noreferrer" onclick={(e) => e.stopPropagation()}>
          {SITE_NAME[a.site]} <ExternalLink size={11} />
        </a>
      {/each}
      {#if (p.posts ?? 1) > 1}<span class="dim posts">{p.posts} publicaciones</span>{/if}
      {#if p.temporary}<span class="pill warn">Temporario</span>{/if}
    </div>
  </div>
</article>

<style>
  .row {
    display: grid;
    grid-template-columns: 112px 1fr;
    gap: 12px;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--panel);
    cursor: pointer;
    outline: none;
    scroll-margin: 12px;
    transition: border-color 0.15s;
  }

  .row:hover {
    border-color: var(--line-strong);
  }

  .row:focus-visible,
  .row.selected {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }

  .photo {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    height: 96px;
    border-radius: 10px;
    overflow: hidden;
    background: var(--panel-2);
    color: var(--text-3);
  }

  .photo img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .photo .pill {
    position: absolute;
    left: 6px;
    bottom: 6px;
    font-size: 10px;
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .total {
    font-size: 17px;
    font-weight: 700;
  }

  .total .dim {
    font-size: 12px;
    font-weight: 400;
  }

  .score {
    float: right;
    min-width: 30px;
    padding: 1px 7px;
    border: 1px solid var(--cheap);
    border-radius: 999px;
    color: var(--cheap);
    font-size: 12px;
    text-align: center;
  }

  .why {
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 11.5px;
    color: var(--cheap);
  }

  .why li::before {
    content: "+ ";
    color: var(--text-3);
  }

  .parts {
    font-size: 12px;
    line-height: 1.5;
  }

  .part {
    white-space: nowrap;
  }

  .warn {
    color: var(--warn);
  }

  .specs {
    font-size: 12.5px;
  }

  .addr {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .addr :global(svg) {
    flex: none;
  }

  .sites {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 3px;
  }

  .posts {
    align-self: center;
    font-size: 11.5px;
  }

  .sites a:hover {
    color: var(--text);
    border-color: var(--text-3);
  }

  @media (max-width: 480px) {
    .row {
      grid-template-columns: 92px 1fr;
      gap: 10px;
    }
    .photo {
      height: 84px;
    }
  }
</style>
