import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { arReadme, README_NAME } from './arReadme';

const BOM = '\uFEFF';
const text = (data: Buffer) => data.toString('utf8');
const lines = (data: Buffer) => text(data).slice(1).split('\r\n');

describe('arReadme', () => {
  it('名前は README.txt（生成ページのファイルは小文字だけなので、ぶつからない）', () => {
    expect(README_NAME).toBe('README.txt');
  });

  it('360 度: 1 行目にタイトル、種類は 360 度、カメラと傾きセンサーの注意。ライセンスの段落は無い', () => {
    const data = arReadme({ ...editConfig, title: '星空の宝さがし' });
    expect(text(data).startsWith(BOM)).toBe(true);
    expect(text(data)).not.toMatch(/[^\r]\n/);
    const body = lines(data);
    expect(body.slice(0, 2)).toEqual(['星空の宝さがし', '='.repeat(20)]);
    expect(body).toContain(
      'このフォルダは、チャットで作った AR の Web ページです（AR の種類: 360 度）。',
    );
    expect(body).toContain('■ 置き方');
    expect(body).toContain(
      '1. ZIP を展開し、中のファイルをすべて同じフォルダのまま Web サーバー（ホスティング）に置きます。',
    );
    expect(body).toContain(
      '2. スマートフォンのブラウザで、置いたフォルダの URL（index.html）を開きます。',
    );
    expect(body).toContain('■ 気をつけること');
    expect(body).toContain(
      '・https:// で始まる URL で公開してください。カメラと傾きセンサーは HTTPS でないと使えません。',
    );
    expect(body).toContain(
      '・index.html を直接開いても動きません。手元で確かめるときは Web サーバーで配ってください（例: このフォルダで python3 -m http.server を実行し、表示された URL を開く）。',
    );
    expect(body).toContain(
      '・ファイルの名前を変えたり、フォルダに分けたりしないでください。ページがファイルを読み込めなくなります。',
    );
    expect(body).toContain(
      '・AR を作り直したときは、新しい ZIP の中身ですべて置き換えてください。1 つずつ置くときは、index.html を最後にしてください（途中で開いた人の端末に、古いファイルが残ることがあります）。',
    );
    expect(body).toContain('・README.txt（このファイル）は置かなくても動きます。');
    expect(text(data)).not.toContain('8thwall-licenses.txt');
    expect(body.at(-1)).toBe('');
  });

  it('カードを付けた ZIP では、置く先の URL と、変えるときは作り直すことを書く', () => {
    const card = lines(arReadme(editConfig, 'https://example.com/ar/'));
    const line =
      '・LINE や SNS のカードは、https://example.com/ar/ に置いたときだけ正しく出ます。置く場所を変えるときは、ZIP を作り直してください。';
    expect(card).toContain(line);
    expect(card.filter((l) => l !== line)).toEqual(lines(arReadme(editConfig)));
  });

  it('画像トラッキング: 種類は画像トラッキング、注意はカメラ、ライセンスの表記を消さない段落がある', () => {
    const body = lines(arReadme(itConfig));
    expect(body[0]).toBe('新商品のポスター');
    expect(body).toContain(
      'このフォルダは、チャットで作った AR の Web ページです（AR の種類: 画像トラッキング）。',
    );
    expect(body).toContain(
      '・https:// で始まる URL で公開してください。カメラは HTTPS でないと使えません。',
    );
    expect(body).toContain(
      '・8thwall-licenses.txt は、ページに入っている画像トラッキングのエンジンのライセンス表記です。消さずに一緒に置いてください。',
    );
  });

  it('タイトルの改行は空白にして、1 行目に収める（CRLF のファイルに LF を混ぜない）', () => {
    const data = arReadme({ ...editConfig, title: '星空の\n宝さがし\r\n2026' });
    expect(lines(data)[0]).toBe('星空の 宝さがし 2026');
    expect(text(data)).not.toMatch(/[^\r]\n/);
  });

  it('設定が無い（読めない）ときは、タイトルと種類を書かずに置き方だけを書く', () => {
    const body = lines(arReadme(null));
    expect(body.slice(0, 2)).toEqual(['AR の Web ページ', '='.repeat(20)]);
    expect(body).toContain('このフォルダは、チャットで作った AR の Web ページです。');
    expect(body).toContain(
      '・https:// で始まる URL で公開してください。カメラやセンサーは HTTPS でないと使えません。',
    );
    expect(text(arReadme(null))).not.toContain('8thwall-licenses.txt');
  });
});
