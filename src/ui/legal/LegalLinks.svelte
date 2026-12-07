<script lang="ts">
  import { MODAL, MODAL_BOX, MODAL_H } from '../chrome/dialog';
  // "นโยบายความเป็นส่วนตัว · ข้อกำหนด" links that open the bundled text in an in-app dialog (no external URL).
  // Used by settings → เกี่ยวกับ, the About box and the setup guide.
  import Icon from '../Icon.svelte';
  import { LEGAL, type LegalDoc } from './content';
  let { termsLabel = 'ข้อกำหนดและคำเตือนความเสี่ยง', privacyLabel = 'นโยบายความเป็นส่วนตัว' }: { termsLabel?: string; privacyLabel?: string } = $props();
  let doc: LegalDoc | null = $state(null);
  const portal = (node: HTMLElement) => { document.body.appendChild(node); return { destroy() { node.remove(); } }; };
  const close = () => { doc = null; };
  function onkey(e: KeyboardEvent) { if (doc && e.key === 'Escape') { e.stopPropagation(); close(); } }
  function onbody(e: MouseEvent) {
    const a = (e.target as HTMLElement).closest?.('a[data-legal]') as HTMLElement | null;
    if (a) { e.preventDefault(); doc = a.dataset.legal as LegalDoc; }
  }
</script>
<svelte:window onkeydown={onkey} />
<button type="button" data-slot="button" class="legal-link cursor-pointer text-primary underline" onclick={() => (doc = 'privacy')}>{privacyLabel}</button> · <button type="button" data-slot="button" class="legal-link cursor-pointer text-primary underline" onclick={() => (doc = 'terms')}>{termsLabel}</button>
{#if doc}
  <div class="{MODAL} legal-modal" use:portal role="presentation" onclick={(e) => { if (e.target === e.currentTarget) close(); }}>
    <div class="{MODAL_BOX} wide legal-box" role="dialog" aria-modal="true" aria-label={doc === 'privacy' ? privacyLabel : termsLabel}>
      <div class={MODAL_H}>{doc === 'privacy' ? privacyLabel : termsLabel} <button class="x" aria-label="ปิด" onclick={close}><Icon name="x" /></button></div>
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="legal-body" onclick={onbody}>{@html LEGAL[doc]}</div>
    </div>
  </div>
{/if}
<style>
  :global(.legal-modal) { z-index: 300; }
  :global(.legal-box) { max-width: 760px; font-size: 13px; line-height: 1.65; }
  :global(.legal-body h1) { font-size: 18px; margin: 0 0 4px; }
  :global(.legal-body h2) { font-size: 14px; margin: 18px 0 6px; }
  :global(.legal-body .upd) { color: var(--muted); margin: 0 0 12px; }
  :global(.legal-body .box) { background: var(--panel2, var(--tint)); border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; margin: 10px 0; }
  :global(.legal-body table) { width: 100%; border-collapse: collapse; margin: 8px 0; }
  :global(.legal-body th), :global(.legal-body td) { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
  :global(.legal-body code) { user-select: all; }
  :global(.legal-body a) { color: var(--accent, #6f9bff); }
  :global(.legal-body ul) { padding-left: 20px; }
</style>
