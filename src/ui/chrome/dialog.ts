// The app's own dialogs (not the shadcn Dialog component): a dimmed overlay (.modal), the box (.modal-box, .wide =
// up to 900px) and the title row (.modal-h with the ✕ button .x). Full screen on the phone layout. The content
// defaults inside (.modal .row / h4 / .chk) stay in style.css in the legacy layer on purpose: a dialog's own
// utilities must still beat them.
export const MODAL = 'modal fixed inset-0 z-50 flex items-center justify-center bg-black/55';
export const MODAL_BOX = 'modal-box max-h-[90vh] w-[520px] overflow-y-auto rounded-[14px] border bg-panel px-4 py-3.5 shadow-[0_25px_50px_-12px_rgb(0_0_0/.45)] [&.settings]:pb-2.5 [&.wide]:w-[min(900px,92vw)] m2:h-full! m2:max-h-full! m2:w-screen! m2:max-w-[100vw]! m2:rounded-none!';
export const MODAL_H = 'modal-h mb-2.5 flex items-center justify-between text-[14px] font-semibold tracking-[.1px] [&_.x]:border-0 [&_.x]:bg-transparent [&_.x_[data-icon]]:mr-0';
/** a label / input row and the button row at the bottom (.end) — for dialogs built as HTML strings */
export const ROW = 'row my-1.5 flex items-center gap-2';
export const ROW_END = 'row end mt-3 mb-1.5 flex items-center gap-2';
