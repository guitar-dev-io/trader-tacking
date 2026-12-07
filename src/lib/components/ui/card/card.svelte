<script lang="ts">
  // shadcn-svelte Card (compact padding for the side panel). Parts: Card.Header / Title / Description / Action / Content / Footer.
  import type { HTMLAttributes } from 'svelte/elements';
  import { cn, type WithElementRef } from '../../../utils';

  let { ref = $bindable(null), class: className, children, ...restProps }: WithElementRef<HTMLAttributes<HTMLDivElement>> = $props();
</script>

<div bind:this={ref} data-slot="card" class={cn('bg-card text-card-foreground flex flex-col gap-3 rounded-lg border py-3 shadow-xs', className)} {...restProps}>
  {@render children?.()}
</div>
