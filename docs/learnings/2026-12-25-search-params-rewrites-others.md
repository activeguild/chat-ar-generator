# `searchParams.delete()` は、残す項目の書き方まで変える

## 起きたこと

- 2026-12-25 撮った写真に入れる QR コードの URL から、SNS などが足す `fbclid` などを除いた（activeguild/chat-ar-generator の `docs/specs/photo-qr.md`）。コードレビューで、1 つでも除くと、残す項目も `?preview` → `?preview=`、`%20` → `+`、`/` → `%2F` に変わり、UTF-8 でない `%8E` は別の文字に化けると分かった

## 原因

`URLSearchParams` は、変更されると全項目を `application/x-www-form-urlencoded` の書き方で組み立て直す。変更していない項目も元の文字列には戻らない

## 学び

- 他人の URL から項目を除くときは、`url.search` を `&` で分けて、除くもの以外を元の文字列のままつなぐ。除くかを決める名前は、`new URLSearchParams(項目)` で元の文字に戻してから比べる（`mc%5Feid` のように書かれていることがある。`decodeURIComponent` は `%8E` で例外になる）
- URL の一部を変える処理のテストには、値の無い項目（`?a`）・`%20`・UTF-8 でない `%8E` を入れる

## 昇格先

検討中: 1 件目。生成ページで URL を書き換える所はほかに無い
