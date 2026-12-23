# 返答の失敗は needsRetry だけでは分からない（断られた回は会話のエラーの項目だけ）

## 起きたこと

- 2026-12-23 タブの題名に「要確認」を出す条件を、画面の通信エラーと `needsRetry` だけで決めたところ、Claude が依頼を断った回が「返答あり」になることがレビューで見つかった（activeguild/chat-ar-generator のタブの題名の PR）

## 原因

依頼を断られた回は、同じ文を送り直しても通らないので `needsRetry` を立てず、会話に `kind: 'error'` の項目を足して正常な応答で返す（`src/lib/chat/agent.ts`・`src/lib/chat/claudeCode.ts`）。失敗の印が 1 か所にまとまっていない。

## 学び

「この回は失敗したか」を画面で判定するときは、通信のエラー・`needsRetry`・会話の最後の項目が `error` か、の 3 つを見る。

## 昇格先

済: `src/components/ChatScreen/ChatScreen.test.tsx`（断られた回の題名を確かめる）
