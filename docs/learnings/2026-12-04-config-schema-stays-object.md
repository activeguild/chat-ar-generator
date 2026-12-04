# 設定のスキーマは z.object のまま保ち、項目をまたいだ決まりは parse の後で確かめる

## 起きたこと

- 2026-12-04 LP・UI・配置を設定で選べるようにしたとき、「manual のときだけ方角が必須」「音のボタンは音を使う機能が ON のときだけ」のような項目をまたいだ決まりが要った。`superRefine` で書くと `Ar360ConfigSchema` が `ZodEffects` になり、Claude Code の経路（`claudeCode.ts`）がツールの入力の形として渡している `Ar360ConfigSchema.shape` が無くなって型エラーになる（PR activeguild/chat-ar-generator#1）

## 原因

Agent SDK の `tool()` は zod のオブジェクトの shape を受け取る。スキーマに refine / transform を付けると、shape を持たない別の型に包まれる

## 学び

`Ar360ConfigSchema` は shape を持つ `z.object` のまま保ち、項目をまたいだ決まりは `parseAr360Config` の中でスキーマの検証の後に確かめる（どちらの経路も `parseAr360Config` を通るので、決まりは 1 か所で済む）。以前の形の設定の読み替え（transform）も、保存用の `StoredAr360ConfigSchema` に分けて、ツールのスキーマには付けない

## 昇格先

不要: 違反すると型エラーで必ず気づくため、静的チェックは要らない
