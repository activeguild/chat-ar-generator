# settings.json の sandbox は、実行環境（bubblewrap）が無いと書き込みを止めない

## 起きたこと

- 2026-12-09 保護対象の確認を Bash では出さない変更の QA で、「保護対象への Bash の書き込みは sandbox の `denyWrite` が止める」を前提に仕様を書いていた。クラウドのセッションで `touch scripts/.qa-probe` を実行すると、そのまま成功した（`which bwrap socat` はどちらも見つからない）
- 前提が崩れたため、仕様を「ローカルでは止めず、CI の `protected-files` とラベルで人が承認する」に書き換えた（ユーザーが決定）。関連: `2026-12-08-hook-string-matching-false-positives.md`

## 原因

- `settings.json` の値（`sandbox.enabled: true`・`denyWrite`）しかテストしておらず、実行環境で実際に効いているかを確かめていなかった。Linux の sandbox は bubblewrap と socat に依存し、無い環境では書き込みが止まらない
- `denyWrite` は `protected-paths.ts` の保護対象の一部（`CLAUDE.md`・`.claude/settings.local.json`・`.node-version` など）を覆っていない

## 学び

- 設定の値をテストしても、その設定が効く実行環境があるとは限らない。ある層を外すときに別の層を根拠にするなら、その層が今の環境で実際に効くかを、書き込みを試して確かめる（試したファイルは消す）
- ローカルの層（フック・sandbox）は環境に依存する。保護対象の変更を確実に止めるのは CI の `protected-files` だけ

## 昇格先

検討中: sandbox の実行環境の有無はセッションの環境で変わり、静的チェックでは判定できない。同じことが 2 回起きたら、`.claude/rules/security.md` に書くか、環境のセットアップで bubblewrap を入れるかを決める
