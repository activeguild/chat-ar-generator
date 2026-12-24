# `pnpm dev & echo $!` で控えた番号を止めても、開発サーバーは残る

## 起きたこと

- 2026-12-24 QA の前に開発サーバーを立て直したつもりが、前のサーバーが残ったままで、新しいほうは `EADDRINUSE` で落ちていた（「画像トラッキングの手に取って見る」の PR）。`/api/health` は 200 なので、QA が終わってから `dev.log` を見て気づき、サーバーを通る項目を流し直した。`2026-12-24-stale-dev-server-answers-health.md` と同じ種類の 2 件目

## 原因

- `$!` は `pnpm` のプロセスの番号で、止めても子の `node scripts/dev.ts`・`next-server` は親を失って動き続ける。`pkill -P` も、親が先に消えていると当たらない

## 学び

- 止めるのは `node scripts/dev.ts` とその子（`ps -eo pid,ppid,args` で番号を見る）。止めた後に `/api/health` が応答しないことを見てから、次を立てる
- 立てた後は `dev.log` に `EADDRINUSE` が無いことを、QA を始める前に見る

## 昇格先

検討中: 2 件目。`.claude/skills/qa-run/SKILL.md` の手順 1 に「止まったことを確かめてから立てる」を足すのがよいが、製品の改善の PR に開発の手順の変更を混ぜないため、別の PR で行う
