// Side-panel sections: `.panel` (a block of a side tab), `.panel-h` (its header), the ราคา tab's collapsible
// `<details class="fold">` sections and its footer. The class names stay (ui.ts folds `.panel.foldable`, tests and
// mobile.css select on them); the look is these utilities. index.html's panels get them from shell.ts.
// m2 = the phone layout: sections become cards (`#side` only — the news page adopts the same NewsFeed element).
const M2_CARD = 'm2:[#side_&]:my-2 m2:[#side_&]:rounded-xl m2:[#side_&]:border m2:[#side_&]:bg-surface-2 m2:[#side_&]:p-3';
export const PANEL = `panel border-b px-3 py-2.5 ${M2_CARD}`;
/** a section of the ราคา tab (12px all round) */
export const PANEL_MKT = `panel border-b p-3 ${M2_CARD}`;
/** the ราคา tab's footer: settings button + read-only note */
export const PANEL_FOOT = `panel panel-foot flex flex-col gap-2 border-b-0 p-3 pb-4 ${M2_CARD} [&_#open-settings]:w-full [&_#open-settings]:justify-center`;

/** a section header; in a panel ui.ts made foldable, the folded header has no gap below */
export const PANEL_H = 'panel-h mb-2 font-semibold m2:[#side_&]:text-[15px] [.folded>&]:mb-0 [#tab-news_&]:flex [#tab-news_&]:items-center [#tab-news_&]:justify-between';
/** the ราคา tab's headers: icon + title + (count) + right-aligned action */
const MKT_H = 'panel-h flex min-h-6 items-center gap-2 text-[12.5px] font-semibold text-foreground m2:[#side_&]:text-[15px] [&>span:first-child]:inline-flex [&>span:first-child]:items-center [&>span:first-child]:gap-2 [&_.ic]:m-0 [&_.ic]:inline-flex [&_.ic]:text-muted-foreground [&>span>i[data-icon]]:m-0 [&>span>i[data-icon]]:inline-flex [&>span>i[data-icon]]:text-muted-foreground [&>i[data-icon]]:m-0 [&>i[data-icon]]:inline-flex [&>i[data-icon]]:text-muted-foreground [&_i[data-icon]_svg]:size-[15px]';
export const PANEL_H_MKT = `${MKT_H} mb-2`;
/** the summary of a ราคา-tab `<details class="panel fold">`: header + chevron (right, points down when open) */
export const FOLD_SUM = `${MKT_H} mb-0 cursor-pointer list-none rounded-md select-none hover:text-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link [[open]>&]:mb-2 [&::-webkit-details-marker]:[display:none] after:mr-1 after:ml-auto after:size-[7px] after:border-solid after:border-muted-foreground after:[border-width:0_1.75px_1.75px_0] after:[transform:rotate(-45deg)] after:transition-transform after:duration-150 after:content-[''] [[open]>&]:after:[transform:translateY(-2px)_rotate(45deg)]`;
/** the count next to a fold's title */
export const FOLD_N = 'fold-n not-empty:rounded-lg not-empty:bg-surface not-empty:px-1.5 not-empty:text-[11px] not-empty:font-semibold not-empty:text-muted-foreground';

/** numeric table in the side tabs (analysis, bounce, practice, news-this-week): first column left, the rest right */
export const STAT = 'stat w-full border-collapse tabular-nums [&_th]:px-[3px] [&_th]:py-[3px] [&_th]:text-right [&_th]:font-normal [&_th]:text-muted-foreground [&_td]:border-t [&_td]:border-surface-2 [&_td]:px-[3px] [&_td]:py-1 [&_td]:text-right [&_th:first-child]:text-left [&_td:first-child]:text-left';
/** price-alert form (market-view.ts adds the symbol chip and the error line) */
export const AL_CHIP = 'al-chip inline-flex max-w-[40%] items-center truncate rounded-l-md border border-r-0 bg-surface-2 px-2 text-[11px] font-semibold text-text-2 empty:[display:none]';
export const AL_ERR = 'al-err mt-1 block text-[11px] text-bad-fg empty:[display:none]';
const FORM = 'relative mt-2 flex gap-2 [&>input]:min-w-0 [&>input]:flex-1 [&>button]:flex-none';
export const ADD_FORM = `${FORM} [&_.sp-host]:contents`;
export const ALERT_FORM = `${FORM} items-stretch [&>input.bad]:border-down [&_.al-chip+input]:-ml-2 [&_.al-chip+input]:rounded-l-none [&_.al-chip+input]:tabular-nums [&_.al-chip:empty+input]:ml-0 [&_.al-chip:empty+input]:rounded-l-md`;
/** the watchlist table (rows: Watchlist.svelte); sticky column header on the panel background */
export const WL = 'w-full border-collapse tabular-nums [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-2 [&_thead_th]:bg-background [&_thead_th]:p-1 [&_thead_th]:text-right [&_thead_th]:text-[11px] [&_thead_th]:font-normal [&_thead_th]:text-muted-foreground [&_thead_th]:shadow-[inset_0_-1px_var(--line)] [&_thead_th:first-child]:text-left m2:[&_thead_th]:px-1.5! m2:[&_thead_th]:py-2.5! m2:[&_thead_th]:text-[14px]!';
export const WL_TIP = 'wl-tip cursor-help text-[12px] text-muted-foreground not-italic focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link [&_[data-icon]]:mr-0';
export const RO_NOTE = 'ro-note m-0 flex items-start justify-center gap-1.5 text-center text-[10.5px] leading-normal text-balance text-muted-foreground [&_i[data-icon]]:mt-px [&_i[data-icon]]:inline-flex [&_i[data-icon]]:flex-none [&_i[data-icon]_svg]:size-3';
