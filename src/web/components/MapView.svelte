<!-- El mapa (Leaflet sobre un fondo vectorial de OpenFreeMap con estilo propio, lib/basemap.ts): lo
     buscado resaltado (la zona dibujada o el contorno de los barrios elegidos, con lo de afuera
     oscurecido); un pin
     por lugar con el total corto del mas barato ("850k", "1.2M") y el borde segun el tercio de
     precio; los avisos en el mismo punto (la misma direccion) comparten pin y muestran cuantos son
     ("750k ·3"), y tocarlo de nuevo pasa al siguiente. Los que se pisarian quedan como un punto
     (siempre se ve el mas barato) hasta acercarse. Tocar un pin elige el aviso (la lista va hasta
     el); elegirlo en la lista centra el mapa en su pin.
     "Dibujar zona": con el dedo o el mouse se rodea la zona (como en Zonaprop) y se busca ahi. -->
<script lang="ts">
  import { Pencil, Trash2, X } from "@lucide/svelte";
  import L from "leaflet";
  import "@maplibre/maplibre-gl-leaflet";
  import "maplibre-gl/dist/maplibre-gl.css";
  import { untrack } from "svelte";
  import { tiers } from "../../shared/describe.ts";
  import { core, declutter, labelWidth, type LatLng } from "../../shared/geo.ts";
  import { short } from "../../shared/money.ts";
  import type { Priced } from "../../shared/types.ts";
  import { basemap } from "../lib/basemap";
  import { outlines } from "../lib/outlines";
  import { clearZone, draw, query, run, select, selection, setZone } from "../lib/state.svelte";

  let { list }: { list: Priced[] } = $props();

  const CABA: L.LatLngTuple = [-34.6118, -58.4173];
  const PIN_H = 24;

  let box: HTMLDivElement;
  let map: L.Map | null = $state(null);
  const layer = L.layerGroup();
  /** Un pin por punto (coordenadas a ~10 m): su marcador y lo que dice. */
  const pins = new Map<string, { mk: L.Marker; label: string }>();
  /** En que pin esta cada aviso. */
  const pinOf = new Map<string, string>();
  /** La busqueda que ya se encuadro (run.id). */
  let framed = -1;
  /** Lo buscado: la zona dibujada o los contornos de los lugares elegidos. */
  let searched: LatLng[][] = $state([]);
  const highlight = L.layerGroup();
  let trace: L.Polyline | null = null;
  let path: LatLng[] = [];

  /** El color de una variable del tema, para Leaflet (que necesita el color escrito). */
  const color = (v: string) => getComputedStyle(box).getPropertyValue(v).trim();

  function point(e: PointerEvent): LatLng {
    const r = box.getBoundingClientRect();
    const ll = map!.containerPointToLatLng(L.point(e.clientX - r.left, e.clientY - r.top));
    return [ll.lat, ll.lng];
  }

  function down(e: PointerEvent) {
    if (!draw.on || !map) return;
    e.preventDefault();
    box.setPointerCapture(e.pointerId);
    path = [point(e)];
    trace = L.polyline(path, { color: color("--accent"), weight: 3, interactive: false }).addTo(map);
  }

  function move(e: PointerEvent) {
    if (!draw.on || !trace) return;
    path.push(point(e));
    trace.setLatLngs(path);
  }

  function up() {
    if (!draw.on || !trace) return;
    trace.remove();
    trace = null;
    setZone(path);
  }

  // Mientras se dibuja el mapa no se arrastra ni hace zoom con doble toque.
  $effect(() => {
    if (!map) return;
    if (draw.on) {
      map.dragging.disable();
      map.doubleClickZoom.disable();
    } else {
      map.dragging.enable();
      map.doubleClickZoom.enable();
    }
  });

  // Que se busco: la zona dibujada, o si no, los contornos de los barrios y localidades elegidos.
  $effect(() => {
    const zone = query.zone;
    const ids = [...query.areas];
    if (zone) {
      searched = [zone];
      return;
    }
    let live = true;
    outlines(ids).then((r) => live && (searched = r));
    return () => {
      live = false;
    };
  });

  // Resaltado: todo lo de afuera oscurecido (un rectangulo del mundo con lo buscado como agujeros) y
  // el borde marcado. Si todavia no hay avisos, el mapa va hasta ahi.
  $effect(() => {
    const rings = searched;
    if (!map) return;
    highlight.clearLayers();
    if (!rings.length) return;
    const world: LatLng[] = [
      [-85, -180],
      [-85, 180],
      [85, 180],
      [85, -180],
    ];
    L.polygon([world, ...rings], { stroke: false, fillColor: color("--map-mask"), fillOpacity: 1, interactive: false }).addTo(highlight);
    L.polygon(rings, { color: color("--accent"), weight: 2.5, opacity: 0.9, fill: false, interactive: false }).addTo(highlight);
    if (!untrack(() => list.length)) map.fitBounds(L.latLngBounds(rings.flat()), { padding: [40, 40], maxZoom: 15 });
  });

  $effect(() => {
    const m = L.map(box, { zoomControl: false }).setView(CABA, 12);
    L.control.zoom({ position: "bottomright" }).addTo(m);
    L.maplibreGL({
      style: basemap(color),
      attributionControl: false,
    }).addTo(m);
    m.attributionControl.addAttribution(
      '<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    );
    highlight.addTo(m);
    layer.addTo(m);
    m.on("zoomend moveend", tidy);
    map = m;
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(box);
    return () => {
      resize.disconnect();
      m.remove();
      map = null;
    };
  });

  /** Que pines muestran el precio y cuales quedan como punto, para lo que se ve ahora. */
  function tidy() {
    if (!map) return;
    const m = map;
    const view = m.getBounds().pad(0.2);
    const boxes = [];
    for (const [id, { mk, label }] of pins) {
      if (!view.contains(mk.getLatLng())) continue;
      const pt = m.latLngToContainerPoint(mk.getLatLng());
      boxes.push({ id, x: pt.x, y: pt.y - PIN_H / 2 - 6, w: labelWidth(label), h: PIN_H });
    }
    const chosen = untrack(() => selection.id);
    const keep = chosen ? (pinOf.get(chosen) ?? null) : null;
    const labeled = declutter(boxes, keep);
    for (const [key, { mk }] of pins) {
      const on = labeled.has(key);
      mk.getElement()?.querySelector(".pin")?.classList.toggle("dot", !on);
      mk.setZIndexOffset(key === keep ? 2000 : on ? 1000 : 0);
    }
  }

  // Los pines: se rehacen cuando cambia la lista (otra busqueda o un filtro). La lista viene del mas
  // barato al mas caro, asi que el primero de cada punto es el que da el precio del pin.
  $effect(() => {
    if (!map) return;
    const tier = tiers(list);
    const chosen = untrack(() => selection.id);
    layer.clearLayers();
    pins.clear();
    pinOf.clear();
    const spots = new Map<string, Priced[]>();
    const points: [number, number][] = [];
    for (const p of list) {
      if (p.lat == null || p.lng == null) continue;
      const key = `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
      const at = spots.get(key);
      if (at) at.push(p);
      else spots.set(key, [p]);
      points.push([p.lat, p.lng]);
    }
    for (const [key, ps] of spots) {
      const p = ps[0];
      const label = short(p.total);
      const count = ps.length > 1 ? `<i>·${ps.length}</i>` : "";
      const on = ps.some((x) => x.id === chosen) ? " on" : "";
      const html = `<span class="pin ${tier(p.total)}${on}">${label}${count}</span>`;
      const title = ps.length > 1 ? `${ps.length} avisos en ${p.address}` : p.address;
      const mk = L.marker([p.lat!, p.lng!], { icon: L.divIcon({ className: "pin-anchor", iconSize: [0, 0], html }), title });
      // Tocarlo elige el mas barato de ese punto; tocarlo de nuevo, el siguiente.
      mk.on("click", () => {
        const i = ps.findIndex((x) => x.id === untrack(() => selection.id));
        select(ps[(i + 1) % ps.length].id, "map");
      });
      mk.addTo(layer);
      pins.set(key, { mk, label: ps.length > 1 ? `${label} ·${ps.length}` : label });
      for (const x of ps) pinOf.set(x.id, key);
    }
    // Encuadrar una vez por busqueda, con los primeros resultados (los que llegan despues no mueven
    // el mapa mientras se lo mira).
    const id = untrack(() => run.id);
    const area = untrack(() => query.zone) ?? core(points);
    if (id !== framed && area && points.length) {
      map.fitBounds(area, { padding: [40, 40], maxZoom: 16 });
      framed = id;
    }
    tidy();
  });

  // El elegido: su pin resaltado y con precio; si vino de la lista, el mapa va hasta el.
  let lit: string | null = null;
  $effect(() => {
    const id = selection.id;
    const from = selection.from;
    if (!map) return;
    const pin = id ? (pinOf.get(id) ?? null) : null;
    for (const key of [lit, pin]) {
      const mk = key ? pins.get(key)?.mk : undefined;
      mk?.getElement()?.querySelector(".pin")?.classList.toggle("on", key === pin);
    }
    lit = pin;
    const mk = pin ? pins.get(pin)?.mk : undefined;
    if (mk && from === "list") map.flyTo(mk.getLatLng(), Math.max(map.getZoom(), 16), { duration: 0.6 });
    else tidy();
  });
</script>

<div class="wrap">
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="map" class:drawing={draw.on} bind:this={box} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}></div>

  <div class="tools">
    {#if draw.on}
      <span class="tip">Rodeá la zona con el dedo o el mouse</span>
      <button class="btn" onclick={() => (draw.on = false)}><X size={15} /> Cancelar</button>
    {:else}
      <button class="btn" onclick={() => ((draw.on = true), (draw.error = null))}><Pencil size={15} /> {query.zone ? "Redibujar zona" : "Dibujar zona"}</button>
      {#if query.zone}
        <button class="btn" onclick={clearZone}><Trash2 size={15} /> Borrar zona</button>
      {/if}
    {/if}
  </div>
  {#if draw.error}
    <p class="notice warn floating">{draw.error}</p>
  {/if}
</div>

<style>
  .wrap {
    position: relative;
    width: 100%;
    height: 100%;
  }

  .map {
    width: 100%;
    height: 100%;
    background: var(--panel-2);
  }

  .map.drawing {
    cursor: crosshair;
    touch-action: none;
  }

  .map.drawing :global(.leaflet-marker-pane) {
    pointer-events: none;
  }

  .tools {
    position: absolute;
    z-index: 1000;
    top: 12px;
    left: 12px;
    right: 12px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    pointer-events: none;
  }

  .tools .btn {
    pointer-events: auto;
    min-height: 36px;
    padding: 0 12px;
    background: var(--panel);
    box-shadow: var(--pop-shadow);
  }

  .tip {
    padding: 7px 12px;
    border-radius: 12px;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: 12.5px;
    font-weight: 700;
  }

  .floating {
    position: absolute;
    z-index: 1000;
    left: 12px;
    right: 12px;
    top: 58px;
    margin: 0;
    max-width: 420px;
  }

  .map :global(.leaflet-container) {
    font-family: var(--font);
  }

  .map :global(.pin-anchor) {
    overflow: visible;
  }

  .map :global(.pin) {
    position: absolute;
    left: 0;
    bottom: 0;
    transform: translate(-50%, -6px);
    padding: 2px 7px;
    border-radius: 999px;
    border: 1.5px solid var(--line-strong);
    background: var(--panel);
    color: var(--text);
    font: 700 11.5px/1.35 var(--font);
    white-space: nowrap;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45);
    cursor: pointer;
    transition:
      transform 0.12s,
      background 0.12s;
  }

  .map :global(.pin::after) {
    content: "";
    position: absolute;
    left: 50%;
    bottom: -5px;
    width: 7px;
    height: 7px;
    background: inherit;
    border-right: inherit;
    border-bottom: inherit;
    transform: translateX(-50%) rotate(45deg);
  }

  .map :global(.pin.cheap) {
    border-color: var(--cheap);
  }

  .map :global(.pin.mid) {
    border-color: var(--mid);
  }

  .map :global(.pin.pricey) {
    border-color: var(--pricey);
  }

  .map :global(.pin:hover) {
    transform: translate(-50%, -6px) scale(1.08);
  }

  .map :global(.pin.dot) {
    width: 12px;
    height: 12px;
    padding: 0;
    border-width: 2.5px;
    font-size: 0;
    transform: translate(-50%, 50%);
  }

  .map :global(.pin.dot.cheap) {
    background: var(--cheap);
  }

  .map :global(.pin.dot.mid) {
    background: var(--mid);
  }

  .map :global(.pin.dot.pricey) {
    background: var(--pricey);
  }

  .map :global(.pin i) {
    margin-left: 4px;
    font-style: normal;
    font-weight: 600;
    opacity: 0.65;
  }

  .map :global(.pin.dot::after) {
    display: none;
  }

  .map :global(.pin.dot:hover) {
    transform: translate(-50%, 50%) scale(1.3);
  }

  .map :global(.pin.on) {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-ink);
    transform: translate(-50%, -6px) scale(1.15);
  }

  .map :global(.leaflet-control-zoom a) {
    background: var(--panel);
    color: var(--text);
    border-color: var(--line);
  }

  .map :global(.leaflet-control-attribution) {
    background: color-mix(in srgb, var(--panel) 80%, transparent);
    color: var(--text-3);
  }

  .map :global(.leaflet-control-attribution a) {
    color: var(--text-2);
  }
</style>
