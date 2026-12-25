import { type Ar360Config, hasDecoys, hasFindOrder, hidesNames } from './config';
import { escapeHtml } from './escapeHtml';
import { SHAPE_NAMES } from './shapeNames';

/** 「見つけた数」を押すと一覧が開くページか */
const hasFoundList = ({ features, ui }: Ar360Config) => features.findGame && ui.counter !== 'none';

/**
 * 見つけた物・まだの物の一覧（docs/specs/find-game-list.md）。開いたときの印と名前は found-list.js が書き換える。
 * はずれのあるゲームでは、まだの物の名前を並べると、どれが当たりかを名前で答えてしまうので隠す
 */
export function foundListView(config: Ar360Config): string {
  if (!hasFoundList(config)) return '';
  const covers = hidesNames(config) || hasDecoys(config);
  const rows = config.objects.flatMap(({ decoy, label, shape }, i) => {
    if (decoy === true) return [];
    const order = hasFindOrder(config) ? `${i + 1}. ` : '';
    const name = escapeHtml(order + (label || SHAPE_NAMES[shape]));
    const first = covers ? `${order}？` : name;
    return `  <li data-item="${i}" data-name="${name}"><span class="found-mark" aria-hidden="true"><i class="icon icon-check"></i></span><span class="found-name">${first}</span><span class="found-state">まだ</span></li>\n`;
  });
  // Safari は list-style: none の一覧を、role が無いと一覧として読み上げない
  return `<dialog id="foundList" aria-labelledby="foundHeading"><div class="panel found-box">
<button class="btn-close" id="foundClose" type="button" aria-label="閉じる" autofocus><i class="icon icon-close" aria-hidden="true"></i></button>
<h2 id="foundHeading"></h2>
<ul role="list">
${rows.join('')}</ul>
</div></dialog>
`;
}
