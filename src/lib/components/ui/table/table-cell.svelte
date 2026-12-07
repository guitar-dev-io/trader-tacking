<script lang="ts">
  import type { HTMLTdAttributes } from 'svelte/elements';
  import { cn, type WithElementRef } from '../../../utils';

  let { ref = $bindable(null), class: className, children, ...restProps }: WithElementRef<HTMLTdAttributes> = $props();
</script>

<td bind:this={ref} data-slot="table-cell" class={cn('px-1.5 py-1.5 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0', className)} {...restProps}>
  {@render children?.()}
</td>
