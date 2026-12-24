import type { Lp } from '../ar360/config';
import { hardToRead, LP_TEXT_OPACITY, lpGrounds, patternHurts } from '../ar360/readability';

/** 文字と、その下地の色の組み合わせ。opacity は文字を薄めて出すときの不透明度 */
type Pair = {
  name: string;
  ground: string;
  text: string;
  grounds: string[];
  /** 下地の色のうち、模様を除いたもの */
  plain: string[];
  opacity: number;
  /** 直す色が無いとき、下地の色を変えるほかにできること */
  stop: string;
};

const HOW =
  '直して、もう一度書き出してください。ただし、ユーザーが指定した色（会話で話した・編集画面で選んだ色）は変えずに、読みにくいことと代わりの色を、色コードではなく色の名前でユーザーに伝えてください。';

function pairsOf(lp: Lp): [Pair, Pair] {
  return [
    {
      name: '文字',
      ground: '背景',
      text: lp.textColor,
      grounds: lpGrounds(lp),
      plain: lpGrounds({ ...lp, pattern: 'none' }),
      opacity: LP_TEXT_OPACITY,
      stop: patternHurts(lp) ? '背景の模様をなし（lp.pattern を none）にするか、' : '',
    },
    {
      name: 'ボタンの文字',
      ground: 'ボタン',
      text: lp.buttonTextColor,
      grounds: [lp.buttonColor],
      plain: [lp.buttonColor],
      opacity: 1,
      stop: '',
    },
  ];
}

const problemOf = ({ text, grounds, opacity }: Pair) => hardToRead(text, grounds, opacity);

const colorsOf = ({ text, plain }: Pair) => [text, ...plain].join().toUpperCase();
/** 前から読みにくい組み合わせの色。読めていたなら null（模様を足して読みにくくなったら伝える） */
const knownProblem = (pair: Pair) => (problemOf(pair) === null ? null : colorsOf(pair));

function pairNotice(pair: Pair): string {
  const { name, ground, stop } = pair;
  const problem = problemOf(pair);
  if (problem === null) return '';
  const { fix } = problem;
  const how =
    fix === null
      ? `どの文字の色でも読みにくさが残るので、${stop}${ground}（グラデーションは上と下の両方）をもっと明るい色か暗い色にしてください。${stop === '' ? '' : 'ユーザーが選んだ・頼んだ模様は、確かめずにやめないでください。'}`
      : `${name}の色を${fix.name}（${fix.color}）にしてください。`;
  return `LP の${name}と${ground}の明るさが近く、屋外のスマホなどで読みにくくなっています。${how}`;
}

/**
 * LP の色が読みにくい書き出しで、Claude に返す文（読めるなら空文字。docs/specs/chat-lp-readable.md）。
 * 前の書き出しから読みにくく、文字と背景（ボタン）の色も同じなら返さない（ユーザーが分かって選んだ色を、書き出すたびに
 * 蒸し返させない）。背景の色は模様を除いて比べる。模様の色はボタンの色で決まり、ボタンだけを変えても下地が変わるため
 */
export function lpNotice(previous: Lp | null, next: Lp): string {
  const known = previous === null ? [] : pairsOf(previous).map(knownProblem);
  const notices = pairsOf(next).map((pair, i) =>
    known[i] === colorsOf(pair) ? '' : pairNotice(pair),
  );
  const text = notices.join('');
  return text === '' ? '' : text + HOW;
}
