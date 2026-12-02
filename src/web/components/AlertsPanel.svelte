<!-- El panel de alertas (a la derecha en la compu, pantalla entera en el telefono): las busquedas
     guardadas que el servidor corre solo y manda por WhatsApp, cada una con su horario, la proxima
     vez, que paso la ultima, y botones para probarla, abrirla, cambiarla, apagarla o borrarla.
     Arriba, crear una con la busqueda que esta en pantalla. Escape o la X lo cierran. -->
<script lang="ts">
  import { BellPlus, LoaderCircle, Pencil, Play, Search, Trash2, X } from "@lucide/svelte";
  import { describeSchedule } from "../../shared/alerts.ts";
  import { ago } from "../../shared/describe.ts";
  import { problem } from "../../shared/query.ts";
  import type { Watch } from "../../shared/types.ts";
  import { alerts, loadAlerts, removeAlert, runAlert, saveAlert } from "../lib/alerts.svelte";
  import { query, search } from "../lib/state.svelte";
  import AlertForm from "./AlertForm.svelte";

  /** null: la lista; "new": crear; una alerta: cambiarla. */
  let editing = $state<"new" | Watch | null>(null);
  const missing = $derived(problem(query));

  $effect(() => {
    void loadAlerts();
  });

  const close = () => (alerts.open = false);

  function when(at: number | null): string {
    if (at == null) return "—";
    const d = new Date(at);
    const today = new Date();
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const hm = d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
    if (d.toDateString() === today.toDateString()) return `hoy ${hm}`;
    if (d.toDateString() === tomorrow.toDateString()) return `mañana ${hm}`;
    return `${d.toLocaleDateString("es-AR", { weekday: "short", day: "numeric" })} ${hm}`;
  }

  function open(w: Watch) {
    Object.assign(query, $state.snapshot(w.query));
    close();
    search();
  }

  function confirmRemove(w: Watch) {
    if (confirm(`¿Borrar la alerta "${w.name}"?`)) void removeAlert(w.id);
  }
</script>

<svelte:window onkeydown={(e) => e.key === "Escape" && close()} />

<div class="backdrop" role="presentation" onclick={close}></div>
<aside class="panel" aria-label="Alertas">
  <header>
    <h2>Alertas por WhatsApp</h2>
    <button class="icon-btn" aria-label="Cerrar" onclick={close}><X size={18} /></button>
  </header>

  {#if alerts.whatsapp}
    <p class="notice warn">{alerts.whatsapp}. Las alertas se guardan igual, pero no van a llegar.</p>
  {/if}
  {#if alerts.error}
    <p class="notice bad">{alerts.error}</p>
  {/if}

  {#if editing}
    <h3>{editing === "new" ? "Nueva alerta con la búsqueda en pantalla" : `Cambiar "${editing.name}"`}</h3>
    <AlertForm watch={editing === "new" ? null : editing} ondone={() => (editing = null)} />
  {:else}
    <p class="muted intro">
      Rent corre la búsqueda sola en el servidor, como un cron, y te manda por WhatsApp los avisos más baratos (o solo los nuevos), con el total, el desglose y el link.
    </p>
    <button class="btn primary" disabled={!!missing} title={missing ?? ""} onclick={() => (editing = "new")}>
      <BellPlus size={16} /> Crear alerta con esta búsqueda
    </button>
    {#if missing}<p class="hint">{missing} para crear una alerta.</p>{/if}

    {#if alerts.loading && !alerts.list.length}
      <p class="dim"><LoaderCircle size={14} class="spin" /> Cargando…</p>
    {/if}
    <ul class="list">
      {#each alerts.list as w (w.id)}
        <li class="item" class:off={!w.enabled}>
          <div class="top">
            <strong>{w.name}</strong>
            <input
              type="checkbox"
              class="switch"
              aria-label="Prendida"
              checked={w.enabled}
              onchange={(e) => saveAlert({ id: w.id, enabled: e.currentTarget.checked })}
            />
          </div>
          <div class="small">{describeSchedule(w.schedule)} · {w.onlyNew ? "solo nuevos" : "los más baratos"}, hasta {w.count}</div>
          <div class="small dim">
            {#if w.enabled}Próxima: {when(w.nextRun)}{:else}Apagada{/if}
            {#if w.lastRun}· Última: {ago(w.lastRun)}, {w.lastResult}{/if}
          </div>
          <div class="actions">
            <button class="btn" disabled={alerts.running != null} onclick={() => runAlert(w.id)}>
              {#if alerts.running === w.id}<LoaderCircle size={14} class="spin" /> Buscando…{:else}<Play size={14} /> Probar ahora{/if}
            </button>
            <button class="btn" onclick={() => open(w)}><Search size={14} /> Abrir</button>
            <button class="icon-btn" aria-label="Cambiar" onclick={() => (editing = w)}><Pencil size={15} /></button>
            <button class="icon-btn" aria-label="Borrar" onclick={() => confirmRemove(w)}><Trash2 size={15} /></button>
          </div>
        </li>
      {:else}
        {#if !alerts.loading}<li class="dim empty">Todavía no hay alertas.</li>{/if}
      {/each}
    </ul>
  {/if}
</aside>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 1900;
    background: rgba(0, 0, 0, 0.45);
  }

  .panel {
    position: fixed;
    z-index: 2000;
    top: 0;
    right: 0;
    bottom: 0;
    width: min(440px, 100vw);
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    overflow-y: auto;
    background: var(--bg);
    border-left: 1px solid var(--line);
    box-shadow: var(--pop-shadow);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-size: 16px;
  }

  h3 {
    margin: 0;
    font-size: 13.5px;
  }

  .notice {
    margin: 0;
  }

  .intro {
    margin: 0;
    font-size: 12.5px;
    line-height: 1.55;
  }

  .hint {
    margin: -4px 2px 0;
    font-size: 12px;
    color: var(--text-3);
  }

  .list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
  }

  .item {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--panel);
  }

  .item.off {
    opacity: 0.6;
  }

  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .small {
    font-size: 12px;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 6px;
  }

  .actions .btn {
    min-height: 34px;
    padding: 0 10px;
    font-size: 12.5px;
  }

  .empty {
    padding: 8px 2px;
  }
</style>
