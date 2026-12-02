<!-- El mapa (Leaflet, calles de OpenStreetMap; en los temas oscuros se invierten sus colores): un pin
     por aviso con su total corto ("850k", "1.2M"), con el borde segun el tercio de precio. Los que
     se pisarian quedan como un punto (siempre se ve el mas barato) hasta acercarse. Tocar un pin
     elige el aviso (la lista va hasta el); elegirlo en la lista centra el mapa en su pin. -->
<script lang="ts">
  import L from "leaflet";
  import { untrack } from "svelte";
  import { tiers } from "../../shared/describe.ts";
  import { core, declutter, labelWidth } from "../../shared/geo.ts";
  import { short } from "../../shared/money.ts";
  import type { Priced } from "../../shared/types.ts";
  import { select, selection, ui } from "../lib/state.svelte";

  let { list }: { list: Priced[] } = $props();

  const CABA: L.LatLngTuple = [-34.6118, -58.4173];
  const PIN_H = 24;

  let box: HTMLDivElement;
  let map: L.Map | null = $state(null);
  const layer = L.layerGroup();
  const markers = new Map<string, { mk: L.Marker; label: string }>();
  let shown = "";

  $effect(() => {
    const m = L.map(box, { zoomControl: false }).setView(CABA, 12);
    L.control.zoom({ position: "bottomright" }).addTo(m);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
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
    for (const [id, { mk, label }] of markers) {
      if (!view.contains(mk.getLatLng())) continue;
      const pt = m.latLngToContainerPoint(mk.getLatLng());
      boxes.push({ id, x: pt.x, y: pt.y - PIN_H / 2 - 6, w: labelWidth(label), h: PIN_H });
    }
    const id = untrack(() => selection.id);
    const labeled = declutter(boxes, id);
    for (const [key, { mk }] of markers) {
      const on = labeled.has(key);
      mk.getElement()?.querySelector(".pin")?.classList.toggle("dot", !on);
      mk.setZIndexOffset(key === id ? 2000 : on ? 1000 : 0);
    }
  }

  // Los pines: se rehacen cuando cambia la lista (otra busqueda o un filtro), del mas barato al mas caro.
  $effect(() => {
    if (!map) return;
    const tier = tiers(list);
    const chosen = untrack(() => selection.id);
    layer.clearLayers();
    markers.clear();
    const points: [number, number][] = [];
    for (const p of list) {
      if (p.lat == null || p.lng == null) continue;
      const label = short(p.total);
      const html = `<span class="pin ${tier(p.total)}${p.id === chosen ? " on" : ""}">${label}</span>`;
      const mk = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "pin-anchor", iconSize: [0, 0], html }), title: p.address });
      mk.on("click", () => select(p.id, "map"));
      mk.addTo(layer);
      markers.set(p.id, { mk, label });
      points.push([p.lat, p.lng]);
    }
    // Encuadrar solo si cambio que avisos hay (no al elegir uno).
    const key = list.map((p) => p.id).join();
    const area = core(points);
    if (key !== shown && area) map.fitBounds(area, { padding: [40, 40], maxZoom: 16 });
    shown = key;
    tidy();
  });

  // El elegido: su pin resaltado y con precio; si vino de la lista, el mapa va hasta el.
  let lit: string | null = null;
  $effect(() => {
    const id = selection.id;
    const from = selection.from;
    if (!map) return;
    for (const key of [lit, id]) {
      const mk = key ? markers.get(key)?.mk : undefined;
      mk?.getElement()?.querySelector(".pin")?.classList.toggle("on", key === id);
    }
    lit = id;
    const mk = id ? markers.get(id)?.mk : undefined;
    if (mk && from === "list") map.flyTo(mk.getLatLng(), Math.max(map.getZoom(), 16), { duration: 0.6 });
    else tidy();
  });
</script>

<div class="map" class:dark={ui.theme !== "paper"} bind:this={box}></div>

<style>
  .map {
    width: 100%;
    height: 100%;
    background: var(--panel-2);
  }

  .map :global(.leaflet-container) {
    font-family: var(--font);
  }

  /* Las calles de OpenStreetMap son claras: en los temas oscuros se invierten (y se apagan). */
  .map.dark :global(.leaflet-tile-pane) {
    filter: invert(1) hue-rotate(180deg) brightness(0.85) contrast(0.9) saturate(0.6);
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
