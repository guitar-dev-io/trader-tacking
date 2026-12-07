<script lang="ts">
  // shadcn-svelte Label (a plain <label>, so wrapping a native checkbox still toggles it)
  import type { HTMLLabelAttributes } from 'svelte/elements';
  import { cn, type WithElementRef } from '../../../utils';

  let { ref = $bindable(null), class: className, children, ...restProps }: WithElementRef<HTMLLabelAttributes> = $props();
</script>

<label bind:this={ref} data-slot="label" class={cn('flex cursor-pointer items-center gap-1.5 text-sm leading-none select-none has-disabled:cursor-not-allowed has-disabled:opacity-50', className)} {...restProps}>
  {@render children?.()}
</label>
