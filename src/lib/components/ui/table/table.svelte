<script lang="ts">
  // shadcn-svelte Table. `wrap` = false drops the scroll container (for tables inside an already scrolling panel).
  import type { HTMLTableAttributes } from 'svelte/elements';
  import { cn, type WithElementRef } from '../../../utils';

  let { ref = $bindable(null), class: className, wrap = true, children, ...restProps }: WithElementRef<HTMLTableAttributes> & { wrap?: boolean } = $props();
</script>

{#if wrap}
  <div data-slot="table-container" class="relative w-full overflow-x-auto">
    <table bind:this={ref} data-slot="table" class={cn('w-full caption-bottom text-sm tabular-nums', className)} {...restProps}>
      {@render children?.()}
    </table>
  </div>
{:else}
  <table bind:this={ref} data-slot="table" class={cn('w-full caption-bottom text-sm tabular-nums', className)} {...restProps}>
    {@render children?.()}
  </table>
{/if}
