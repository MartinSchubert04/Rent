<!-- Un numero entero con puntos de miles mientras se escribe ("1.200.000"), teclado numerico en el
     telefono. Vacio = sin limite (null). -->
<script lang="ts">
  let { value = $bindable(), placeholder, label, prefix = "" }: { value: number | null; placeholder: string; label: string; prefix?: string } = $props();

  const AR = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
  const shown = $derived(value == null ? "" : AR.format(value));

  function input(e: Event & { currentTarget: HTMLInputElement }) {
    const digits = e.currentTarget.value.replace(/\D/g, "");
    value = digits ? Number(digits) : null;
    e.currentTarget.value = value == null ? "" : AR.format(value);
  }
</script>

<label class="money">
  <span class="lbl">{label}</span>
  <span class="wrap">
    {#if prefix}<span class="dim">{prefix}</span>{/if}
    <input class="num" inputmode="numeric" autocomplete="off" value={shown} {placeholder} oninput={input} />
  </span>
</label>

<style>
  .money {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .lbl {
    font-size: 12px;
    color: var(--text-2);
  }

  .wrap {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    padding: 0 12px;
    border: 1px solid var(--line-strong);
    border-radius: 12px;
    background: var(--bg);
  }

  .wrap:focus-within {
    border-color: var(--accent);
  }

  input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: none;
    outline: none;
  }
</style>
