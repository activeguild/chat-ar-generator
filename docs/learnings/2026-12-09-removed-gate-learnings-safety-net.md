# ゲートを外すときは、そのゲートを安全網として当てにしている学びを探す

## 起きたこと

- 2026-12-09 CI の分数を減らすため、PR の差分のミューテーションテストを CI から外した（`docs/specs/ci-minutes-reduction.md`）。コードレビューで important が 1 件出た。`docs/learnings/2026-12-04-accepted-mutant-detected-locally.md` は昇格先を「不要: CI が必ず落とすので取り残されることもない」としており、外した CI のジョブを前提にしていた
- 関連: `2026-12-04-accepted-mutant-detected-locally.md`

## 原因

学びの昇格先の「不要」には、「別のゲートが拾うから」という理由のものがある。ゲートを外す変更で、その理由を前提にした学びを見直していなかった

## 学び

- CI のジョブ・フック・lint などのゲートを外す・弱めるときは、`docs/learnings/` をゲートの名前（例: `CI`・`Mutation test`）で grep し、昇格先が「不要」でそのゲートを理由にしているものを探す。見つかったら、残るゲート（ローカルの手順など）に移す
- 外したゲートの代わりになる手順（今回は `/create-pr` の Step 9）に、その学びを書き込む

## 昇格先

済: `.claude/skills/create-pr/SKILL.md`
