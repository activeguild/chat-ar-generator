import { type ArConfig, isImageTracking } from '../ar/config.ts';

/** 大文字を含むので、生成ページのファイル（名前は小文字だけ。arFiles.ts）とぶつからない */
export const README_NAME = 'README.txt';

/**
 * ZIP に入れる置き方の説明。ZIP を Web サーバーに置くのは作った人でなくお客さんの Web の担当者のことが多く、
 * HTTPS が要る・直接開いても動かない、をファイルと一緒に渡す。
 * Windows のメモ帳で文字化け・改行の崩れなく読めるよう、UTF-8 の BOM 付き・CRLF にする。
 * cardUrl は、リンクを送ったときのカードを付けた ZIP の、置く先の URL
 */
export function arReadme(config: ArConfig | null, cardUrl?: string): Buffer {
  const tracking = config !== null && isImageTracking(config);
  const kind = config === null ? '' : `（AR の種類: ${tracking ? '画像トラッキング' : '360 度'}）`;
  const devices =
    config === null ? 'カメラやセンサー' : tracking ? 'カメラ' : 'カメラと傾きセンサー';
  const lines = [
    // CRLF のファイルに LF を混ぜないよう、タイトルの改行は空白にする
    config?.title.replace(/\r?\n/g, ' ') ?? 'AR の Web ページ',
    '='.repeat(20),
    '',
    `このフォルダは、チャットで作った AR の Web ページです${kind}。`,
    '',
    '■ 置き方',
    '1. ZIP を展開し、中のファイルをすべて同じフォルダのまま Web サーバー（ホスティング）に置きます。',
    '2. スマートフォンのブラウザで、置いたフォルダの URL（index.html）を開きます。',
    '',
    '■ 気をつけること',
    `・https:// で始まる URL で公開してください。${devices}は HTTPS でないと使えません。`,
    '・index.html を直接開いても動きません。手元で確かめるときは Web サーバーで配ってください（例: このフォルダで python3 -m http.server を実行し、表示された URL を開く）。',
    '・ファイルの名前を変えたり、フォルダに分けたりしないでください。ページがファイルを読み込めなくなります。',
    '・AR を作り直したときは、新しい ZIP の中身ですべて置き換えてください。1 つずつ置くときは、index.html を最後にしてください（途中で開いた人の端末に、古いファイルが残ることがあります）。',
    ...(cardUrl === undefined
      ? []
      : [
          `・LINE や SNS のカードは、${cardUrl} に置いたときだけ正しく出ます。置く場所を変えるときは、ZIP を作り直してください。`,
        ]),
    '・README.txt（このファイル）は置かなくても動きます。',
    ...(tracking
      ? [
          '・8thwall-licenses.txt は、ページに入っている画像トラッキングのエンジンのライセンス表記です。消さずに一緒に置いてください。',
        ]
      : []),
    '',
  ];
  return Buffer.from(`\uFEFF${lines.join('\r\n')}`, 'utf8');
}
