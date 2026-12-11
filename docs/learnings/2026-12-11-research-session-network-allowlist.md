# 定期調査のクラウドセッションでは、出典のサイトの多くが読めない

## 起きたこと

360 度 AR の事例の定期調査（`docs/specs/preset-research.md`）で、出典を読もうとした ascii.jp・lqd.jp・www.vodafone.co.uk・www.adsoftheworld.com・www.retaildive.com が、どれも `getaddrinfo ENOTFOUND` で読めなかった（activeguild/chat-ar-generator#43）。検索（WebSearch）は結果を返すが、その抜粋だけでは事例を使えない（手順の「出典のページを読んで中身を確かめる」）。読めたのは info.nianticspatial.com（8th Wall のブログ）などに限られ、日本の事例はほとんど確かめられなかった。

## 原因

クラウドセッションの外向きの通信は、環境のネットワークの設定で許したドメインだけに絞られている。許されていないホストは名前解決の段階で失敗する（サイトが無いのと同じ見え方になる）。

## 学び

- 事例の候補は、読めるドメイン（いまは info.nianticspatial.com など）の出典から選ぶと、確かめずに捨てる手間が減る。読めなかったホストは PR の「確認してほしいこと」に書き、人に環境の許可を頼む
- `ENOTFOUND` は「サイトが無い」ではなく「許されていない」ことが多い。同じ失敗が 2 つ続いたら、それ以上ほかのサイトを試さない

## 昇格先

検討中: 環境のネットワーク設定を人が変えるかどうかで、スキル（`.claude/skills/preset-research/SKILL.md`）に読めるドメインを書くかが変わるため
