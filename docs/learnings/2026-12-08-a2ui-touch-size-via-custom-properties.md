# A2UI の部品は自前のトークンを知らない。公開カスタムプロパティで合わせ、大きさは実測で決める

## 起きたこと

- 2026-12-08 UI の刷新（docs/specs/ui-refresh.md）で、自前の Button を 44px（`$size-touch`）にし、QA を回した。390px 幅の QA で、質問カード（A2UI）の「送信」が 34px、選択肢のチップが 25px で NG になった。色も A2UI の既定の青のままで、全体の藍と合わず、白文字のコントラストは 4.3:1 だった（activeguild/chat-ar-generator#3）。関連する既存の学び: 2026-12-04-a2ui-text-needs-markdown.md

## 原因

A2UI の部品は A2UI 自身の既定値（色・余白・角丸）で描かれ、このプロジェクトの `_variables.scss` を読まない。単体テストは A2UI の描画を差し替えているので気づけず、`impeccable detect` もソースのスキャンでは拾えなかった（画面を走査して初めて低コントラストが出る）。余白を `calc(... - 1lh)` で割り出そうとしたが、A2UI の行の高さが想定と違い、44px にならなかった（47〜48px）

## 学び

A2UI の見た目は、A2UI が公開しているカスタムプロパティ（`--a2ui-color-primary`、`--a2ui-button-padding` など。`node_modules/@a2ui/web_core/src/universal/basic_catalog/components/*.js` のコメントに一覧がある）を `QuestionCard.module.scss` で設定して合わせる。内部のクラスは上書きしない。大きさは計算で出さず、Playwright で `getBoundingClientRect().height` を測って決める（チップは 12px、ボタンは枠線の 1px 分多く要った）。A2UI を更新したら、ボタンと選択肢の実寸を測り直す

## 昇格先

検討中: A2UI の実寸（44px）を機械的に検査するには実ブラウザが要り、1 件目で形が定まらない。2 件目が出たら QA の固定項目にできないかを検討する
