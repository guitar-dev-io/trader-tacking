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
