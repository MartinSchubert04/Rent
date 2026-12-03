// El estilo del mapa de fondo (vectorial, OpenFreeMap: datos de OpenStreetMap, gratis y sin clave),
// armado aca para que se lean las calles y los barrios sobre el tema oscuro: sin edificios ni relieve,
// las calles claras sobre un suelo casi negro, las avenidas y autopistas mas anchas y claras, los
// nombres de calles al acercarse y los de barrios y localidades siempre. Los colores salen de las
// variables --map-* del tema (themes.css); `color` las lee.
import type { StyleSpecification } from "maplibre-gl";

const FONT = ["Noto Sans Regular"];
const BOLD = ["Noto Sans Bold"];

const lines = (geom: string) => ["match", ["geometry-type"], [geom, `Multi${geom}`], true, false];
const cls = (...names: string[]) => ["match", ["get", "class"], names, true, false];
/** Ancho que crece con el zoom: [zoom, ancho] de a pares. */
const grow = (...stops: number[]) => ["interpolate", ["exponential", 1.6], ["zoom"], ...stops];

export function basemap(color: (v: string) => string): StyleSpecification {
  const c = {
    land: color("--map-land"),
    water: color("--map-water"),
    park: color("--map-park"),
    street: color("--map-street"),
    avenue: color("--map-avenue"),
    highway: color("--map-highway"),
    rail: color("--map-rail"),
    border: color("--map-border"),
    label: color("--map-label"),
    place: color("--map-place"),
  };
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: { omt: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
    layers: [
      { id: "land", type: "background", paint: { "background-color": c.land } },
      { id: "park", type: "fill", source: "omt", "source-layer": "landuse", filter: cls("park", "cemetery", "grass", "pitch", "stadium"), paint: { "fill-color": c.park } },
      { id: "green", type: "fill", source: "omt", "source-layer": "park", paint: { "fill-color": c.park } },
      { id: "wood", type: "fill", source: "omt", "source-layer": "landcover", filter: cls("wood", "grass"), paint: { "fill-color": c.park } },
      { id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": c.water } },
      { id: "river", type: "line", source: "omt", "source-layer": "waterway", paint: { "line-color": c.water, "line-width": grow(10, 1, 16, 4) } },
      {
        id: "border",
        type: "line",
        source: "omt",
        "source-layer": "boundary",
        minzoom: 9,
        filter: [">=", ["get", "admin_level"], 4],
        paint: { "line-color": c.border, "line-width": 1.2, "line-dasharray": [3, 2] },
      },
      {
        id: "street",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        minzoom: 12,
        filter: ["all", lines("LineString"), cls("minor", "service", "track")],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": c.street, "line-width": grow(12, 0.5, 14, 1.5, 16, 4, 18, 12) },
      },
      {
        id: "rail",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        minzoom: 10,
        filter: ["all", lines("LineString"), cls("rail", "transit"), ["!=", ["get", "brunnel"], "tunnel"]],
        paint: { "line-color": c.rail, "line-width": grow(10, 1, 16, 2.5), "line-dasharray": [2, 1.5] },
      },
      {
        id: "avenue",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        filter: ["all", lines("LineString"), cls("primary", "secondary", "tertiary", "trunk")],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": c.avenue, "line-width": grow(10, 0.8, 13, 1.8, 16, 7, 18, 18) },
      },
      {
        id: "highway",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        filter: ["all", lines("LineString"), cls("motorway")],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": c.highway, "line-width": grow(9, 1, 13, 2.5, 16, 9, 18, 20) },
      },
      {
        id: "street-name",
        type: "symbol",
        source: "omt",
        "source-layer": "transportation_name",
        minzoom: 15,
        filter: cls("minor", "service"),
        layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": FONT, "text-size": 11 },
        paint: { "text-color": c.label, "text-halo-color": c.land, "text-halo-width": 1.5 },
      },
      {
        id: "avenue-name",
        type: "symbol",
        source: "omt",
        "source-layer": "transportation_name",
        minzoom: 13,
        filter: cls("primary", "secondary", "tertiary", "trunk", "motorway"),
        layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": BOLD, "text-size": grow(13, 10, 17, 13) },
        paint: { "text-color": c.label, "text-halo-color": c.land, "text-halo-width": 1.8 },
      },
      {
        id: "place",
        type: "symbol",
        source: "omt",
        "source-layer": "place",
        minzoom: 10,
        filter: cls("city", "town", "village", "suburb", "neighbourhood", "quarter"),
        layout: {
          "text-field": ["get", "name"],
          "text-font": BOLD,
          "text-size": ["match", ["get", "class"], ["city", "town"], 15, ["suburb", "village"], 13, 12],
          "text-transform": "uppercase",
          "text-letter-spacing": 0.08,
          "text-max-width": 8,
        },
        paint: { "text-color": c.place, "text-halo-color": c.land, "text-halo-width": 2, "text-opacity": 0.85 },
      },
    ],
  } as StyleSpecification;
}
