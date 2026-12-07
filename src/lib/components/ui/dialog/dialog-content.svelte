<script lang="ts">
  // shadcn-svelte Dialog content: portal + overlay + centred panel; the close button uses the app's own "x" icon.
  import { Dialog as DialogPrimitive, type WithoutChildrenOrChild } from 'bits-ui';
  import type { Snippet } from 'svelte';
  import { cn } from '../../../utils';
  import Icon from '../../../../ui/Icon.svelte';
  import Overlay from './dialog-overlay.svelte';

  let {
    ref = $bindable(null),
    class: className,
    portalProps,
    children,
    showCloseButton = true,
    ...restProps
  }: WithoutChildrenOrChild<DialogPrimitive.ContentProps> & {
    portalProps?: DialogPrimitive.PortalProps;
    children: Snippet;
    showCloseButton?: boolean;
  } = $props();
</script>

<DialogPrimitive.Portal {...portalProps}>
  <Overlay />
  <DialogPrimitive.Content
    bind:ref
    data-slot="dialog-content"
    class={cn(
      'bg-popover text-popover-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 fixed top-1/2 left-1/2 z-50 grid max-h-[90vh] w-full max-w-[calc(100%-1rem)] -translate-x-1/2 -translate-y-1/2 gap-3 overflow-y-auto rounded-xl border p-4 shadow-2xl duration-150 sm:max-w-lg',
      className,
    )}
    {...restProps}
  >
    {@render children?.()}
    {#if showCloseButton}
      <DialogPrimitive.Close class="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 absolute top-3 right-3 flex cursor-pointer rounded-sm p-0.5 opacity-80 transition-opacity hover:opacity-100 focus-visible:ring-[3px] focus-visible:outline-none">
        <Icon name="x" size={14} bare />
        <span class="sr-only">ปิด</span>
      </DialogPrimitive.Close>
    {/if}
  </DialogPrimitive.Content>
</DialogPrimitive.Portal>
