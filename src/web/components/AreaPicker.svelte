<!-- Elegir donde buscar: se escribe parte del nombre de un barrio de Capital, un partido o una
     localidad del GBA ("pale", "nunez", "martinez"), se toca uno de la lista y queda como chip (hasta
     8). Enter elige el primero; Escape cierra la lista. -->
<script lang="ts">
  import { X } from "@lucide/svelte";
  import { findPlaces, place } from "../../shared/places.ts";
  import { MAX_AREAS } from "../../shared/query.ts";

  let { areas = $bindable() }: { areas: string[] } = $props();

  let text = $state("");
  let open = $state(false);
  const found = $derived(open ? findPlaces(text).filter((p) => !areas.includes(p.id)).slice(0, 8) : []);
  const full = $derived(areas.length >= MAX_AREAS);

  function add(id: string) {
    if (!full && !areas.includes(id)) areas = [...areas, id];
    text = "";
  }

  function key(e: KeyboardEvent) {
    if (e.key === "Enter" && found.length) {
      e.preventDefault();
      add(found[0].id);
    } else if (e.key === "Escape") {
      open = false;
    } else if (e.key === "Backspace" && !text && areas.length) {
      areas = areas.slice(0, -1);
    }
  }
</script>

<div class="picker">
  <div class="box">
    {#each areas as id (id)}
      <span class="tag">
        {place(id)?.name ?? id}
        <button type="button" aria-label="Sacar {place(id)?.name}" onclick={() => (areas = areas.filter((a) => a !== id))}>
          <X size={13} />
        </button>
      </span>
    {/each}
    <input
      bind:value={text}
      placeholder={full ? `Máximo ${MAX_AREAS} lugares` : areas.length ? "Otro barrio o localidad" : "Barrio o localidad (Palermo, Martínez…)"}
      disabled={full}
      onfocus={() => (open = true)}
      onblur={() => setTimeout(() => (open = false), 150)}
      oninput={() => (open = true)}
      onkeydown={key}
      autocomplete="off"
      aria-label="Barrios"
    />
  </div>
  {#if found.length}
    <ul class="menu" role="listbox">
      {#each found as p (p.id)}
        <li>
          <button type="button" onmousedown={(e) => e.preventDefault()} onclick={() => add(p.id)}>
            {p.name}
            <span class="dim">{p.parent ?? (p.kind === "partido" ? "partido" : "Capital")}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .picker {
    position: relative;
  }

  .box {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 5px 8px;
    border: 1px solid var(--line-strong);
    border-radius: 12px;
    background: var(--bg);
  }

  .box:focus-within {
    border-color: var(--accent);
  }

  .tag {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 3px 4px 3px 10px;
    border-radius: 999px;
    background: var(--panel-2);
    border: 1px solid var(--line-strong);
    font-size: 12.5px;
  }

  .tag button {
    display: inline-flex;
    padding: 3px;
    border-radius: 50%;
    color: var(--text-2);
  }

  .tag button:hover {
    background: var(--hover);
    color: var(--text);
  }

  input {
    flex: 1;
    min-width: 140px;
    min-height: 32px;
    border: 0;
    background: none;
    outline: none;
  }

  .menu {
    position: absolute;
    z-index: 1100;
    left: 0;
    right: 0;
    top: calc(100% + 4px);
    margin: 0;
    padding: 4px;
    list-style: none;
    max-height: 300px;
    overflow: auto;
    background: var(--panel);
    border: 1px solid var(--line-strong);
    border-radius: 12px;
    box-shadow: var(--pop-shadow);
  }

  .menu button {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    min-height: 38px;
    padding: 0 10px;
    border-radius: 8px;
    text-align: left;
  }

  .menu button:hover {
    background: var(--hover);
  }
</style>
