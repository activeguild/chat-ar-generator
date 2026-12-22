# ツールの項目ごとの説明は、Claude Code の経路の Claude に届かない

## 起きたこと

- 2026-12-22 `set_ar_config` の `objects[].orbit` の意味と「省くと止まる」という注意を `src/lib/chat/tools.ts` の項目の説明にだけ書いていた。開発サーバーの既定の経路（Claude Code）では届かないことがコードレビューで分かった（activeguild/chat-ar-generator、`docs/specs/ar360-object-orbit.md`）

## 原因

`src/lib/chat/claudeCode.ts` は、ツール全体の説明と zod のスキーマだけを渡す。JSON Schema 側の項目ごとの `description` は API の経路でしか使われない。

## 学び

設定の項目を足すとき、Claude が守らないと困る意味・注意は、項目の説明だけでなく、両方の経路に届く所（ツール全体の説明か `src/lib/chat/prompt.ts` の指示）にも書く。

## 昇格先

検討中: zod のスキーマに `.describe` を付けて両方の経路で同じ文を使えば二重に書かずに済むが、既存の項目すべてにかかわる
