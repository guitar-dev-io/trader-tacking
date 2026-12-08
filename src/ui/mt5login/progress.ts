// Progress text of the in-app MT5 setup (pushed by the main process on 'mt5-auto' {state:'setup'}), shared by the
// connect card and the setup guide. One listener for the whole window (the preload's on() has no unsubscribe).
import { writable } from 'svelte/store';
export const setupText = writable('');
if (typeof vcg !== 'undefined' && vcg.onMt5Auto) vcg.onMt5Auto((m: any) => { if (m && m.state === 'setup') setupText.set(String(m.text || '')); });
