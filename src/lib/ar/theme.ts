import type { Lp } from '../ar360/config';
import { contrast } from '../ar360/readability';

/** ボタンの色と白との明るさの比がこれより小さいと、白いカードの上でボタンの形が見えない */
const PALE = 1.25;

/**
 * LP で選んだボタンの色・形と書体を、体験中のカードとボタンにも使うための <body> の属性（design-ar.md の 5 章）。
 * クラスは LP（#start）と同じ名前にし、同じ CSS（runtime/ar360.css）が当たるようにする
 */
export function lpTheme(lp: Lp): { classes: string; style: string } {
  const pale = contrast(lp.buttonColor, ['#FFFFFF']) < PALE;
  return {
    classes: [
      `lp-font-${lp.font}`,
      `lp-btn-${lp.buttonRadius}`,
      ...(pale ? ['accent-pale'] : []),
    ].join(' '),
    // 色は検証で #RRGGBB に限っているので、style 属性にそのまま入れてよい
    style: `--lp-button: ${lp.buttonColor}; --lp-button-text: ${lp.buttonTextColor}`,
  };
}
