// Candlestick pattern markers and TD Sequential counts — the same detectors the price-action analysis uses
// (src/core/analysis.ts), so the chart markers and the analysis always agree.
import type { IndicatorDef, Marker } from './types';
import { PAT, _patterns, _td, type PatternKey } from '../analysis';
import { atr, bool } from './util';

const UP = '#26a69a', DOWN = '#ef5350', GREY = '#787b86';

export const PATTERNS: IndicatorDef[] = [
  {
    id: 'candles', name: 'Candlestick Patterns', nameTh: 'รูปแบบแท่งเทียน', tags: ['engulfing', 'hammer', 'doji', 'morning star', 'pin bar', 'inside bar'], category: 'patterns', placement: 'overlay', format: 'price',
    desc: 'ป้ายบนแท่งที่เข้ารูป Engulfing, Hammer/Pin bar, Shooting star, Morning/Evening star, Doji, Inside bar',
    inputs: [{ key: 'bull', label: 'รูปขาขึ้น', type: 'bool', default: true }, { key: 'bear', label: 'รูปขาลง', type: 'bool', default: true }, { key: 'neutral', label: 'Doji / Inside bar', type: 'bool', default: false }],
    outputs: [],
    calc: (b, p) => {
      const pats = _patterns(b, atr(b, 14)), markers: Marker[] = [], on = { 1: bool(p, 'bull', true), [-1]: bool(p, 'bear', true), 0: bool(p, 'neutral', false) } as Record<number, boolean>;
      pats.forEach((list: PatternKey[], i: number) => {
        for (const k of list) { const d = PAT[k]; if (!on[d.dir]) continue; markers.push({ index: i, text: d.short, title: d.name, position: d.dir === 1 ? 'below' : 'above', color: d.dir === 1 ? UP : d.dir === -1 ? DOWN : GREY }); }
      });
      return { values: {}, markers };
    },
  },
  {
    id: 'tdseq', name: 'TD Sequential (setup)', nameTh: 'นับ TD Sequential', tags: ['demark', 'td9', 'td count'], category: 'patterns', placement: 'overlay', format: 'price',
    desc: 'นับแท่งที่ปิดสูงกว่า/ต่ำกว่าราคาปิด 4 แท่งก่อนติดกัน ครบ 9 แสดงตัวเลขเด่น',
    inputs: [{ key: 'all', label: 'แสดงทุกตัวเลข (ไม่ใช่แค่ 9)', type: 'bool', default: false }],
    outputs: [],
    calc: (b, p) => {
      const t = _td(b), all = bool(p, 'all', false), markers: Marker[] = [];
      for (let i = 0; i < b.length; i++) {
        const u = t.up[i] as number, d = t.dn[i] as number;
        if (u && (all || u === 9)) markers.push({ index: i, text: String(u), position: 'above', color: u === 9 ? '#ff9800' : GREY });
        if (d && (all || d === 9)) markers.push({ index: i, text: String(d), position: 'below', color: d === 9 ? '#00bcd4' : GREY });
      }
      return { values: {}, markers };
    },
  },
];
