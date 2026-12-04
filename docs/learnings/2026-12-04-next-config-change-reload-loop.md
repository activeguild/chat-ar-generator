# 開発サーバーの起動中に next.config.ts を変えると、画面が再読み込みを繰り返すことがある

## 起きたこと

- 2026-12-04 `pnpm dev` の起動中に `next.config.ts`（`skipTrailingSlashRedirect` / `agentRules`）を書き換えた後、チャット画面が 6 秒で 48 回再読み込みした。HMR の WebSocket に `{"type":"reloadPage","data":"HMR hash mismatch"}` が流れていた（PR 作成前）

## 原因

設定の変更で開発サーバーが自分で再起動した後、Turbopack の状態と画面の HMR の状態が食い違った。アプリのコードの問題ではなく、`.next` を消して開発サーバーを起動し直すと再現しなくなった

## 学び

`next.config.ts` を変えたら、開発サーバーを止めて `.next` を消してから起動し直す。画面が勝手に再読み込みを繰り返すときは、まず HMR のメッセージ（`reloadPage` の理由）を見て、アプリのバグかどうかを切り分ける

## 昇格先

不要: 開発サーバーの一時的な状態で、起動し直せば直る
