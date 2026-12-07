<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';
  import { cn, type WithElementRef } from '../../../utils';

  let { ref = $bindable(null), orientation = 'horizontal', class: className, ...restProps }: WithElementRef<HTMLAttributes<HTMLDivElement>> & { orientation?: 'horizontal' | 'vertical' } = $props();
</script>

<div bind:this={ref} role="none" data-slot="separator" data-orientation={orientation} class={cn('bg-border shrink-0 data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-px', className)} {...restProps}></div>
