# A2UI を暗色にするには、公開カスタムプロパティの面・入力・選択肢の色も合わせる

## 起きたこと

全面ダークのテーマに切り替えた直後の質問カードで、背景はトークンの色になったのに、選択肢（チップ）と自由入力欄だけが A2UI 既定の灰色のままだった。`--a2ui-color-primary` などボタン用の変数だけを前の UI 刷新で合わせていたため。関連: `docs/specs/futuristic-ui.md`（決定 #9）。

## 原因

A2UI の見た目は、ボタン用（`--a2ui-color-primary` 系）とは別に、面（`--a2ui-color-surface` / `--a2ui-color-on-surface`）、入力（`--a2ui-color-input` / `--a2ui-color-on-input`）、選択肢（`--a2ui-choicepicker-chip-background` など）、文字（`--a2ui-text-color`）が個別の変数で決まる。公開カスタムプロパティの一覧は `@a2ui/react` の README などにはなく、`@a2ui/web_core/src/universal/basic_catalog/components/*.d.ts` にだけ書かれている。

## 学び

A2UI の配色を変えるときは、まずその `.d.ts` から `--a2ui-*` を全部拾い、色に関わるもの（`color` / `background` / `border` を含む名前）をトークンに割り当てる。ボタンだけ見て終えると、ライト↔ダークの切り替えで灰色や白が残る。内部のクラスを上書きしなくても、変数だけで揃えられる。

## 昇格先

不要: A2UI のバージョンで変数の一覧が変わり得て、機械的に検査できる形が定まらない。QA のスクリーンショット（白・灰色の面が残っていないか）で確かめる
