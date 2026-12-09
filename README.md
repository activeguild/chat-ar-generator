# chat-ar-generator

チャットでユーザーにヒアリングしながら AR の Web ページを構築・配信するシステム。

## 作成できる AR のタイプ

| タイプ | 元にするプロジェクト |
| --- | --- |
| 画像トラッキング AR | `activeguild/8thwall-react-three-fiber`（React 依存を外し、素の three.js に） |
| タップ検出（平面検出）AR | `activeguild/world-tracking-zan` |
| 360 度 AR | `activeguild/360ar` |

## 方針

- チャット UI は A2UI（https://a2ui.org/）を使う
- ユーザーと Claude は API 経由でやりとりする（開発サーバーでは、開発者本人の手元の Claude Code を使える）
- 各 AR プロジェクトの技術を、Web ページに読み込める JavaScript に変換する（中核技術）
- 出力する Web ページは単体で動作する（アセットは別）
- モーションセンサー・カメラなど、ユーザー操作が必要な許可を考慮する
- まずはシンプルに始め、ローカルで検証を重ねる
- 開発のハーネスは `activeguild/ar-studio` をベースにする

## 開発

### 必要なもの

- Node.js 24 以上（`.node-version`）
- pnpm（`package.json` の `packageManager` のバージョン。`corepack enable` で揃う）
- Claude を呼ぶ手段。開発サーバー（`pnpm dev` / `pnpm dev:https`）と本番のビルドで経路が違う
  - 開発サーバー（既定）: 手元にインストールした Claude Code。ターミナルで `claude` を実行してログインしておく。**開発者本人のローカル開発専用**（claude.ai のログインを他人向けのサービスで使わせることは認められていない）。Claude Code の組み込みの道具（ファイル・コマンド・Web）とこのリポジトリの CLAUDE.md は使わせない
  - 本番のビルド（`pnpm build` → `pnpm start`）と `CLAUDE_BACKEND=api`: Anthropic API。`ant auth login`（Claude Console にブラウザでサインインする）、または `.env.local` に `ANTHROPIC_API_KEY`（コミットしない）
  - プロジェクトは作った経路を覚えていて、別の経路では見るだけになる（理由が画面に出る）

### 開発コマンド

```bash
pnpm install
```

```bash
pnpm dev
```

http://localhost:3000 を開き、「新しい AR を作る」を押すと Claude がヒアリングを始める。質問に答えていくと、右側に生成した 360 度 AR ページのプレビューが出る（PC ではドラッグで見回せる）。

設定を書き出した後は、プレビューの LP と体験画面の右上の鉛筆（「LP を編集」「3D を編集」）で、Claude に頼まずに手で直せる（幅 768px 以上の画面だけ）。編集画面は左に一覧・中央にキャンバスか 3D ビュー・右に選んだものの設定の 3 列。LP は Studio のように、キャンバスで部品を押して選び、文字をその場で書き換え、つまみや左の一覧のドラッグで並べ替える（追加・削除・全体の見た目・画像も直せる）。3D は 8th Wall のエディタのように、床のグリッドを外から見る 3D ビューでオブジェクトを選び、矢印（ギズモ）や床の上のドラッグで動かし、ハンドルで向きと大きさを変える（「体験の視点」に切り替えて見た目を確かめられる。並べ方・背景・機能・体験中の UI も直せる）。「確定」で保存・書き出しし、同時に Claude に手で直したことを伝える（Claude を 1 回呼ぶので料金がかかる）。

チャット画面と API は PC の localhost（3000 番）だけで待ち受け、LAN には出さない（認証が無く、同じ LAN の誰でも API の利用料を使えてしまうため）。生成ページ（`/ar/<ID>/`）だけを別のサーバーが LAN の 3001 番で公開する。

スマホで確かめるときは、同じ LAN につないで HTTPS で起動する（カメラと傾きセンサーは HTTPS でないと使えない）。設定を書き出すと、チャット画面に URL（`https://<PC の LAN の IP>:3001/ar/<ID>/`）と QR コードが出る（起動直後の証明書を作っている間は「準備をしています」と出て、公開できると自動で切り替わる）。

```bash
pnpm dev:https
```

証明書は手元で作った自己署名のもの（PC の LAN の IP は証明書に入っていない）なので、スマホで開くと最初に警告が出る。自分の PC が出している URL であることを確かめてから、次の手順で進める。

- iPhone（Safari）: 「この接続ではプライバシーが保護されません」の画面で「詳細を表示」→「この Web サイトを閲覧」→ 確認の画面でもう一度「Web サイトを閲覧」
- Android（Chrome）: 「この接続ではプライバシーが保護されません」の画面で「詳細設定」→「<IP>（安全ではありません）にアクセスする」

進めた後は、開始ボタン → （iPhone は）傾きセンサーの許可 → カメラの許可の順に出る。許可すればカメラと傾きセンサーが使える。警告を進めた記録はブラウザを閉じると消えることがあり、そのときはもう一度進める。

本番のビルド（`pnpm build` → `pnpm start`）も PC の中（127.0.0.1:3000）だけで待ち受ける。

### 作れるもの（いまは 360 度 AR だけ）

- 背景: 方向性から自動生成（空・星・太陽や月・山並み・地面）、またはチャット欄の「画像を添付」から送った 360 度画像（JPEG / PNG、10 MB 以下、8192×4096 画素以下、横:縦 2:1）。アップロードした画像はそれぞれ別の名前で保存し、Claude が用途を確かめて書き出したときだけ使う
- オブジェクト: three.js の基本形状 9 種類・色・ラベル・大きさ。並べ方は「周りを一周 / 正面に弧 / 正面に集める / ばらばら / 1 つずつ指定」から選び、高さと大きさは 1 つずつ変えられる
- LP（開始画面）: 部品（画像・ロゴ・見出し・文・箇条書き・開始ボタン・操作説明・余白）を 1〜12 個、好きな順に並べて組む。全体では文字の揃え・縦の位置・背景（単色 / 2 色のグラデーション / 360 度背景をぼかす / アップロードした画像）・配色・書体（ゴシック / 明朝 / 丸ゴシック）・ボタンの角を選ぶ。LP の画像は、主に Claude が会話に出す画像のカードから送る（JPEG / PNG、5 MB 以下、4096×4096 画素以下）。チャット欄の「画像を添付」から送った画像も、この上限に収まれば Claude が用途を確かめて LP に使う
- できないことを頼んだとき: Claude が理由を一言伝え、いまある部品で近い形を選択肢で出す
- 体験中の画面: 方角の目盛り・背景の切り替え・音のボタン・正面をそろえるボタン・見つけた数を、それぞれ出さない / 上 / 下から選ぶ。照準は出す / 出さない
- 機能（それぞれ ON/OFF）: 見つけるゲーム / 立体音響 / 花火 / 歩いて近づく

Claude の使用量: チャット画面の見出しの下に、そのプロジェクトで Claude を呼んだ分の合計（入力・キャッシュの読み込み・キャッシュの書き込み・出力のトークン数と、API の料金表で計算した金額）を出す。AR を 1 つ作るのにかかった量はここで確かめられる。Claude Code の経路（`pnpm dev`）では、金額は API で払った場合の目安で、実際の請求ではない

参照している AR のプロジェクト（`activeguild/360ar` など）から取り込んでいるのは three.js で描画する中核技術だけで、LP や画面の配置は取り込まない。どれもチャットでユーザーの選んだ内容から Claude が提案して決める。

生成したページは `output/<プロジェクト ID>/` に書き出され、そのフォルダだけで動く（three.js も同じフォルダに入る）。仕様は `docs/specs/ar360-chat-generator.md`。

| コマンド                               | 内容                                                                                            |
| -------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `pnpm dev:https`                       | `pnpm dev` の HTTPS 版（スマホの確認用。自己署名の証明書）。`pnpm dev` も生成ページを HTTP で LAN の 3001 番に出す |
| `pnpm lint` / `pnpm lint:fix`          | Biome（lint + format + 独自プラグイン）、色の直書き検査、ゲート回避コメントの検査、仕様書の検査、Dependabot の見直し日の検査、学びの検査 |
| `pnpm typecheck`                       | 型チェック                                                                                      |
| `pnpm test` / `pnpm test:coverage`     | テスト。`test:coverage` はカバレッジ 100% 未満で失敗                                            |
| `pnpm mutation:diff` / `pnpm mutation` | ミューテーションテスト（比較の基準との差分 / 全体。基準は積み上げの子 PR なら親のブランチ、それ以外は `origin/main`）。生存 1 件で失敗。レポートは `.mutator/report/index.html` |
| `pnpm build`                           | 本番ビルド（`next build`）                                                                      |
| `pnpm check`                           | lint → typecheck → test:coverage → build                                                        |
| `pnpm verify [script...]`              | lint / typecheck / test:coverage / build を 1 つずつ実行し、終了コードと作業ツリーの指紋を `.claude/verification/` に記録（Claude Code の完了前検証が根拠にする） |
| `pnpm qa:install` / `pnpm qa:check`    | QA 用の Chromium のインストール（初回・Playwright の更新後）と、Playwright・Chromium・対象 URL の確認 |

### 構成

```
src/app/         App Router（ページ・レイアウト・Route Handler の /api/*）
src/components/  部品（<Name>/ に .tsx・.module.scss・.test.tsx）
src/lib/         画面と API で共有する型・関数（lib/api/ は画面からの API 呼び出し）
src/styles/      _variables.scss がデザイントークン
runtime/         生成ページに入れる JavaScript と CSS（ar360.js・ar360.css）。素の three.js で動く中核技術。編集画面の 3D ビュー（scene-editor.js、/editor/ で配る）もここ
scripts/         検査スクリプト（色の直書き、ゲート回避コメント、仕様書、Dependabot の見直し日、学び）
lint/            Biome のプラグイン（new Function の検出）
mutators/        mutator のプラグイン
design.md        UI デザイン仕様（いまは雛形）
docs/specs/      機能要望から確定した仕様書（機能ごとに 1 ファイル。作り方は docs/specs/README.md）
docs/learnings/  開発中の学び・気づき（1 件 1 ファイル。書き方は docs/learnings/README.md）
CLAUDE.md        開発ルールと開発の流れ（AI エージェントも人も読む）
.claude/         ルール・スキル・サブエージェント・フック（フックもテスト対象）
data/            プロジェクトとチャットの履歴（ローカルに生成。コミットしない）
output/          生成した AR ページ（ローカルに生成。コミットしない）
```

DB・外部ストレージ・エラー監視はまだ入れていない。デプロイもまだせず、ローカルで検証する。入れるときは `/spec` で決めてから足す。

### 環境変数

| 名前                | 用途                                                                    | 設定する場所                                      |
| ------------------- | ----------------------------------------------------------------------- | ------------------------------------------------- |
| `ANTHROPIC_API_KEY` | サーバー側から Anthropic API を呼ぶためのキー（画面には渡さない）        | `.env.local`（`ant auth login` を使うなら不要）   |
| `CLAUDE_BACKEND`    | 開発サーバーで使う経路。`api` で Anthropic API、それ以外・未指定は Claude Code。本番のビルドでは無視して常に API | `.env.local`（任意） |
| `AR_LAN_PORT` / `AR_LAN_PROTOCOL` / `AR_LAN_STATUS_FILE` | 生成ページを LAN に出すサーバーのポート・プロトコル・状態ファイル。`pnpm dev` が自動で渡す | 設定しない |
| `APP_ENVIRONMENT`   | `/api/health` の `environment`。ビルド時に埋め込む（未指定なら `local`） | 手元は不要                                        |
| `APP_VERSION`       | `/api/health` の `version`（コミット SHA）。ビルド時に埋め込む（未指定なら `local`） | 手元は不要                           |

実行時に使う環境変数を足したら、この表に名前と用途を書き、`.env.local`（コミットしない）に値を入れる。値はここに書かない。

### ブランチと PR

- 長く残るブランチは `main` だけ。作業ブランチから `main` 向けに PR を作る。PR は「検証できる 1 単位」で切り、積み上げる子 PR は親の作業ブランチ向けに作る（最大 3 段、マージは下から順に人が行う。手順は `.claude/skills/create-pr/SKILL.md` の「積み上げ PR」）
- `main` へのマージは人が行う（Claude はマージしない）

### 品質ゲート（CI）

PR と `main` への push で `.github/workflows/ci.yml` が動く。GitHub Actions の分数を抑えるため、**ドラフトの PR ではどのジョブも動かず**、Ready にしたときに全ジョブが動く（仕様は `docs/specs/ci-minutes-reduction.md`）。ドラフトのあいだは、ローカルで `pnpm verify` と `pnpm mutation:diff` を通してから Ready にする。

| ジョブ   | 内容                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------- |
| check    | lint / 型 / テスト（カバレッジ 100%）/ ビルド                                                     |
| security | `pnpm audit`（high 以上）、gitleaks（秘密情報の検出）                                             |
| sast     | Semgrep                                                                                           |

[mutator](https://github.com/mizchi/mutator) のミューテーションテストは、PR の差分の分（`pnpm mutation:diff`）は CI では動かさず、Ready にする前にローカルで実行する。全体のミューテーションテストは `.github/workflows/mutation-full.yml` が、2 週間に 1 回（偶数週の月曜 3:00 日本時間。全体が最後に成功したコミットから `main` が変わっていなければ飛ばす。上限 120 分）と、Actions の画面からの手動実行で動かす。`main` への push では動かさない。

### 依存の更新

- Dependabot が毎週月曜 09:00（日本時間）に、`main` 向けの更新 PR を作る。公開から 7 日経ったバージョンだけを取り込む
- CI が緑で、本番用の依存はローカルで動作を確かめてから、人がマージする。メジャー更新はリリースノートを確認する
- 上げられない更新は `.github/dependabot.yml` の `ignore` に入れ、項目の直前のコメントに理由と「見直し: YYYY-MM-DD」を書く（`pnpm lint` が見直し日の無い項目を落とす）

### 依存の監査の除外

`pnpm audit`（CI の Security）は、`package.json` の `pnpm.auditConfig.ignoreGhsas` にある脆弱性を数えない。除外するのは、直せず、このアプリでは突かれる経路が無いものだけにする。

| 脆弱性 | 対象 | 除外する理由 | 外す条件 |
| --- | --- | --- | --- |
| GHSA-mrhx-c7xc-m3w5（high） | zod < 4.6.6 | チャットの質問カードに使う A2UI（0.17.0）が zod 3 の内部を前提にしており、zod 4 では送信ボタンが動かない。内容は、上限つきの巨大な配列を検証させるとメモリを使い果たすもの。zod で検証する値は、A2UI の質問（サーバーが組み立てる）、API の入力（`src/lib/projects/requests.ts`）、Claude のツールの入力（`src/lib/chat/tools.ts`・`src/lib/ar360/config.ts`。大きさは Claude の返答の上限 max_tokens で決まる）、`project.json`（`src/lib/projects/store.ts`。このアプリが書く）。このうち他人が値を選べるのは API だけで、API は同じマシンのこのアプリの画面からの依頼しか受け付けない（Host と Origin の検査、開発サーバーは localhost だけで待ち受け）。入力の大きさを抑えているのは本文の上限 11 MB（`next.config.ts`）だけ（配列の件数の上限はこの脆弱性の対象そのものなので、対策にはならない） | A2UI が zod 4 に対応したら、zod を上げてこの除外を外す（`.github/dependabot.yml` の zod の ignore も外す） |

### 開発の流れ

1. 失敗するテストを書いてから実装する
2. `pnpm check` と `pnpm mutation:diff` を通す
3. QA チェックリストを作り、ローカルで実行する。見つかったバグは直し、チェックリストを最初から流し直す
4. 実行結果つきのチェックリストを本文に入れて `main` 向けの PR を作る

Claude Code では `/create-pr` が 2〜4 をまとめて行う（`/qa-plan`・`/qa-run` を単独で呼ぶこともできる）。詳細は `CLAUDE.md`。
