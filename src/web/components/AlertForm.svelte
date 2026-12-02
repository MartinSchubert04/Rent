<!-- Crear o cambiar una alerta: el nombre, cuando corre (cada N horas, o a ciertas horas de ciertos
     dias, como un cron), si manda solo lo nuevo y cuantos avisos. La busqueda es la que esta en
     pantalla (al crearla) o la que ya tenia (al cambiarla, con la opcion de reemplazarla). -->
<script lang="ts">
  import { Plus, X } from "@lucide/svelte";
  import { DAYS, EVERY_HOURS, defaultName, describeSchedule, normalizeSchedule } from "../../shared/alerts.ts";
  import type { Schedule, Watch } from "../../shared/types.ts";
  import { saveAlert } from "../lib/alerts.svelte";
  import { query } from "../lib/state.svelte";

  let { watch = null, ondone }: { watch?: Watch | null; ondone: () => void } = $props();

  const start = () => watch;
  const w0 = start();
  let name = $state(w0?.name ?? defaultName(query.areas));
  let onlyNew = $state(w0?.onlyNew ?? true);
  let count = $state(w0?.count ?? 5);
  let useCurrent = $state(!w0);
  let saving = $state(false);

  // Cada modo guarda lo suyo, para no perderlo al ir y volver.
  const s0: Schedule = w0?.schedule ?? { kind: "every", hours: 6 };
  let mode = $state<Schedule["kind"]>(s0.kind);
  let every = $state(s0.kind === "every" ? s0.hours : 6);
  let times = $state<string[]>(s0.kind === "at" ? [...s0.times] : ["09:00"]);
  let days = $state<number[]>(s0.kind === "at" ? [...s0.days] : [0, 1, 2, 3, 4, 5, 6]);
  const final = $derived(normalizeSchedule(mode === "every" ? { kind: "every", hours: every } : { kind: "at", times, days }));

  const toggleDay = (d: number) => (days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort());

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    saving = true;
    const body: Partial<Watch> = { id: watch?.id, name, schedule: final, onlyNew, count, enabled: watch?.enabled ?? true };
    if (useCurrent) body.query = $state.snapshot(query);
    if (await saveAlert(body)) ondone();
    saving = false;
  }
</script>

<form class="form" onsubmit={submit}>
  <label class="field">
    <span>Nombre</span>
    <input class="input" bind:value={name} maxlength="80" />
  </label>

  <div class="field">
    <span>Cuándo</span>
    <div class="chips">
      <button type="button" class="chip" class:on={mode === "every"} onclick={() => (mode = "every")}>Cada tantas horas</button>
      <button type="button" class="chip" class:on={mode === "at"} onclick={() => (mode = "at")}>A ciertas horas</button>
    </div>
  </div>

  {#if mode === "every"}
    <div class="chips">
      {#each EVERY_HOURS as h (h)}
        <button type="button" class="chip" class:on={every === h} onclick={() => (every = h)}>{h === 24 ? "1 día" : `${h} h`}</button>
      {/each}
    </div>
  {:else}
    <div class="times">
      {#each times as _, i (i)}
        <span class="time">
          <input class="input" type="time" bind:value={times[i]} />
          {#if times.length > 1}
            <button type="button" class="icon-btn" aria-label="Sacar horario" onclick={() => (times = times.filter((__, j) => j !== i))}><X size={15} /></button>
          {/if}
        </span>
      {/each}
      {#if times.length < 6}
        <button type="button" class="btn" onclick={() => (times = [...times, "18:00"])}><Plus size={15} /> Otra hora</button>
      {/if}
    </div>
    <div class="chips">
      {#each DAYS as d, i (d)}
        <button type="button" class="chip day" class:on={days.includes(i)} onclick={() => toggleDay(i)}>{d}</button>
      {/each}
    </div>
  {/if}
  <p class="hint">{describeSchedule(final)}</p>

  <label class="opt">
    <span>Solo avisos nuevos <span class="dim">(si no hay, no manda nada)</span></span>
    <input type="checkbox" class="switch" bind:checked={onlyNew} />
  </label>

  <div class="field">
    <span>Cuántos avisos por mensaje</span>
    <div class="chips">
      {#each [3, 5, 10] as n (n)}
        <button type="button" class="chip" class:on={count === n} onclick={() => (count = n)}>{n}</button>
      {/each}
    </div>
  </div>

  {#if watch}
    <label class="opt">
      <span>Reemplazar su búsqueda por la que está en pantalla</span>
      <input type="checkbox" class="switch" bind:checked={useCurrent} />
    </label>
  {/if}

  <div class="actions">
    <button type="button" class="btn" onclick={ondone}>Cancelar</button>
    <button class="btn primary" disabled={saving}>{watch ? "Guardar" : "Crear alerta"}</button>
  </div>
</form>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .field > span {
    font-size: 12px;
    color: var(--text-2);
  }

  .times {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .time {
    display: inline-flex;
    align-items: center;
    gap: 2px;
  }

  .time .input {
    width: 120px;
    color-scheme: dark;
  }

  .day {
    min-width: 52px;
    justify-content: center;
  }

  .hint {
    margin: 0;
    font-size: 12px;
    color: var(--text-3);
  }

  .opt {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 13px;
    cursor: pointer;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
</style>
