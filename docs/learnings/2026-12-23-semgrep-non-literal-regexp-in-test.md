# テストの中でも、変数から作った正規表現は Semgrep が落とす

## 起きたこと

- 2026-12-23 ランタイムの表の数値を照合するテストを、テンプレート文字列を渡した `new RegExp` で書いた。手元の `pnpm check` は通ったが、CI の sast だけが `detect-non-literal-regexp` で落ちた（activeguild/chat-ar-generator#101）

## 原因

Semgrep は手元の `pnpm check` に入っておらず、CI でしか動かない。対象にはテストのファイルも入り、値が固定でも、変数を埋め込んだ正規表現は指摘になる。

## 学び

テストの照合は、決まった文字列なら `toContain`、形で見るなら正規表現リテラルで書く。変数を埋め込んだ正規表現は使わない。

## 昇格先

不要: CI の Semgrep が必ず検査する
