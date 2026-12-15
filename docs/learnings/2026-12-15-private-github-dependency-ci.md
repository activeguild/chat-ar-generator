# 非公開の GitHub リポジトリを依存に入れると、手元では入っても CI で取れない

## 起きたこと

- 2026-12-15 画像トラッキングの PR（activeguild/chat-ar-generator#63）で、CI の `pnpm install` が `git clone git@github.com:activeguild/8thwall-react-three-fiber.git` で落ちた。手元（Claude の作業環境）ではインストール・ビルド・新しい clone からのインストールまで通っていた

## 原因

- 依存を `github:owner/repo#コミット` で書いたが、取得元が非公開だったので、pnpm は lockfile に `git+ssh://git@github.com/...` で記録した。CI には SSH の鍵も、そのリポジトリを読む権限も無い
- 手元の作業環境は GitHub への通信に認証が付くため、非公開のリポジトリでも取れてしまい、気づかなかった

## 学び

- GitHub の URL で依存を足したら、lockfile の `resolution` を見る。`git+ssh` や `repo: git@github.com:...` になっていたら、CI では取れない
- 非公開の取得元から使うものが少数のファイルなら、`vendor/` に同梱して取得元のコミットを書き残す（`vendor/8thwall/README.md`）。第三者の圧縮済みのファイルは lint の対象から外す
- 「新しい clone からインストールできる」の確認は、認証の付かない環境（CI）でしか意味を持たない

## 昇格先

検討中: lockfile の `git+ssh` を検査スクリプトで落とせる（`scripts/check-*.ts`）。依存を GitHub の URL で足すことがもう一度あれば、検査を足す
