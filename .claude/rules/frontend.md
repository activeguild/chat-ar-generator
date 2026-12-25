---
paths: "src/**/*.{tsx,scss}"
---

# Frontend ルール

次は lint が検査するので、ここには書かない（`pnpm lint` で落ちる）:
class コンポーネント、`any`、`interface`、型 import の区別、hooks の依存配列、`new Promise(async ...)`、
待たれていない Promise、`dangerouslySetInnerHTML`、色の直書き（`.scss` / `.tsx`）、
文字の大きさ・角丸・余白などのトークンでない値、共通の部品を使わない `<button>` と手書きの `<svg>`、`design.md` に載っていない部品とトークン。

## コンポーネント設計

- 部品は `src/components/<Name>/` に `<Name>.tsx` / `<Name>.module.scss` / `<Name>.test.tsx` をまとめて置く
- コンポーネント・hooks・型・関数の**名前や責務を変えたら、内包する要素（関数名・props 名・引数名）も新しい責務に合わせて見直す**。名前がずれていても型は通るので機械的には検出されない（例: `imageUtils` を `mediaUtils` に広げたら `resizeImage` → `resize`）
- **親が子の内部状態・DOM を `requestAnimationFrame` / `setInterval` / `MutationObserver` でポーリング・監視するのは禁止**。更新のタイミングと競合して古いデータを掴む。代わりに、コールバック props（`onReady(data)`）・状態のリフトアップ・Context・`useImperativeHandle` を使う
- 入力途中の値（`#FF` のような正しくない色など）を見せないときは、正しくない部分だけを外した「見せる用の値」を純粋な関数で 1 つ作り、その値を表示する**すべての経路**（プレビュー・iframe へ送る状態など）で使う。設定全体を古いまま止めたり、経路ごとに別の判定を書いたりすると、ほかの編集まで映らなくなる
- 複数箇所から使われる共有コンポーネントの `.module.scss` を、1画面の見た目のために直接書き換えない。`className` を受け取って呼び出し側のクラスを合成する。利用箇所の洗い出しは相対 import も拾える形で grep する（`grep -rn "import.*Foo"`）

## TypeScript

- API のレスポンス型は `src/lib/` に置き、Route Handler とクライアントの両方から参照する（片方だけ変えるとコンパイルで落ちるようにする）

## スタイリング

- 必ず `design.md` に従い、0 章の手順で進める（1 章の 2 つの原則で置く場所とアイコンにするかを決める → 6.1 で部品を選ぶ → 足りなければ `design.md` に書いてから作る）。長さは `rem()` で包む
- 固定のスタイルは CSS Modules（`.module.scss`）に書く。インライン `style` は実行時に決まる動的な値だけ
- `select` の既定の矢印を消すときは `appearance: none` と `-webkit-appearance: none` をセットで書く（Safari / iOS WebView）
- Grid / Flex の中間コンテナに `min-height: 0`（または `min-width: 0`）が無いと、`max-height` などの制約が子に伝わらない。`1fr` の行が縮まないときはここを疑う

## 日付・タイムゾーン

- 期限切れなどの判定をブラウザのローカル時刻（`new Date()` 同士の比較）で行わない。サーバー側で判定した結果をフラグで返し、クライアントは表示だけを担う

## 非同期処理とエラーハンドリング

- `catch` は必ずエラーを受け取り、`console.error` などに渡す。引数を受け取らずに定型のエラー表示だけ出すと、原因が完全に消える
- 通信を始める UI は、失敗・タイムアウト時に**待ち状態から必ず抜ける**こと（スピナーや disabled が残らない）。完了を待つ処理では、API のエラーが「失敗」ではなく「終わらない」として現れる。この種の不具合はまず HTTP ステータスを疑う
- コンポーネントのアンマウント・再実行で不要になった通信は `AbortController` で中断し、中断による失敗を画面に出さない
- 音・動画などを鳴らす部品は、止まる合図を次の 2 つまで見る
  - **`hidden` で隠すだけの画面**（確定を送っている間の編集画面など）では、部品が消えないので `useEffect` の後始末が走らない。隠れたことを合図に止める
  - **iframe（プレビュー・3D ビュー）に触れた**ことは、外のページの `blur` では分からない（指でなぞる操作では起きない）。iframe の `contentWindow` で `pointerdown` を受け、中のページが入れ替わるたびに付け直す。QA はタッチのドラッグでも確かめる
- 巨大なコンポーネントの中のエラー処理は、純粋な関数に切り出してそれを単体テストする
