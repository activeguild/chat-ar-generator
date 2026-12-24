import type { ArConfig } from '../ar/config';
import type { Lp } from '../ar360/config';
import { hardToRead, LP_TEXT_OPACITY, lpGrounds, patternHurts } from '../ar360/readability';

/** 文字と、その下地の色の組み合わせ。opacity は文字を薄めて出すときの不透明度 */
type Pair = {
  name: string;
  ground: string;
  text: string;
  grounds: string[];
  opacity: number;
  /** 直す色が無いとき、下地の色を変えるほかにできること */
  stop: string;
};

const HOW =
  '直して、もう一度書き出してください。ただし、ユーザーが指定した色（会話で話した・編集画面で選んだ色）は変えずに、読みにくいことと代わりの色を、色コードではなく色の名前でユーザーに伝えてください。';

/** 読みにくい色を書き出した返答の中の質問に返す文。質問を出すとそこで返答が終わり、直す前の LP をユーザーが見ることになる */
export const READ_FIRST =
  '質問は出していません。先に書き出しの結果を読んでください。LP の色を直して書き出し直してから、もう一度質問してください。ユーザーが指定した色なら変えずに、読みにくいことと代わりの色を伝えてから、もう一度質問してください。';

function pairsOf(lp: Lp): [Pair, Pair] {
  return [
    {
      name: '文字',
      ground: '背景',
      text: lp.textColor,
      grounds: lpGrounds(lp),
      opacity: LP_TEXT_OPACITY,
      stop: patternHurts(lp) ? '背景の模様をなし（lp.pattern を none）にするか、' : '',
    },
    {
      name: 'ボタンの文字',
      ground: 'ボタン',
      text: lp.buttonTextColor,
      grounds: [lp.buttonColor],
      opacity: 1,
      stop: '',
    },
  ];
}

const colorsOf = ({ text, grounds }: Pair) => [text, ...grounds].join().toUpperCase();

function pairNotice({ name, ground, text, grounds, opacity, stop }: Pair): string {
  const problem = hardToRead(text, grounds, opacity);
  if (problem === null) return '';
  const { fix } = problem;
  const how =
    fix === null
      ? `どの文字の色でも読みにくさが残るので、${stop}${ground}（グラデーションは上と下の両方）をもっと明るい色か暗い色にしてください。`
      : `${name}の色を${fix.name}（${fix.color}）にしてください。`;
  return `LP の${name}と${ground}の明るさが近く、屋外のスマホなどで読みにくくなっています。${how}`;
}

/**
 * LP の色が読みにくい書き出しで、Claude に返す文（読めるなら空文字。docs/specs/chat-lp-readable.md）。
 * 前の書き出しと同じ組み合わせのことは返さない（ユーザーが分かって選んだ色を、書き出すたびに蒸し返させない）
 */
export function lpNotice(previous: Lp | null, next: Lp): string {
  const before = previous === null ? [] : pairsOf(previous).map(colorsOf);
  const notices = pairsOf(next).map((pair, i) =>
    colorsOf(pair) === before[i] ? '' : pairNotice(pair),
  );
  const text = notices.join('');
  return text === '' ? '' : text + HOW;
}

/**
 * 返答の中で読みにくい LP にしたまま、質問を出そうとしているか。before はその返答の始まりの設定。
 * 知らせたかではなく、いまの設定で見る（色を変えない・失敗した 2 回目の書き出しで、直したことにしない）
 */
export function mustReadFirst(before: ArConfig | null, now: ArConfig | null): boolean {
  return now !== null && lpNotice(before?.lp ?? null, now.lp) !== '';
}
