// Classes shared by the journal page, the trade drawer and Insights (Tailwind; the old jr-* names stay for tests).
export const SEG =
  'jr-seg inline-flex max-w-full overflow-x-auto rounded-[9px] border bg-surface p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:[display:none] [&>button]:cursor-pointer [&>button]:rounded-[7px] [&>button]:border-0 [&>button]:bg-transparent [&>button]:px-3 [&>button]:py-1.5 [&>button]:text-base [&>button]:whitespace-nowrap [&>button]:text-muted-foreground [&>button.on]:bg-primary [&>button.on]:text-white';
export const CARD = 'jr-card min-w-0 rounded-xl border bg-surface px-4 py-3.5';
export const CH = 'jr-ch mb-2.5 flex flex-wrap items-center gap-2.5 [&>b]:inline-flex [&>b]:items-center [&>b]:gap-[7px] [&>b]:text-[14px] [&>b_svg]:text-muted-foreground';
export const TBL =
  'jr-tbl w-full border-collapse text-[12.5px] tabular-nums [&_th]:border-b [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-medium [&_th]:whitespace-nowrap [&_th]:text-muted-foreground [&_th.on]:text-foreground [&_td]:border-b [&_td]:px-2 [&_td]:py-[7px] [&_td]:whitespace-nowrap [&_tr:last-child_td]:border-b-0 [&_td:last-child]:text-right [&_th:last-child]:text-right [&_tbody_tr:hover_td]:bg-hover';
export const TBL_SM = 'sm [&_td]:px-1.5 [&_th]:px-1.5 [&_td:first-child]:whitespace-normal [&_td:first-child]:[overflow-wrap:anywhere] [&_tr[data-sym]]:cursor-pointer';
export const TW = 'jr-tw overflow-x-auto';
export const side = (s: string) => 'jr-side rounded-[5px] px-[7px] py-px text-xs font-bold ' + s + (s === 'buy' ? ' bg-up/18 text-up' : ' bg-down/18 text-down');
