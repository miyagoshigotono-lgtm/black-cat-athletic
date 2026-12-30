# 黒猫アスレチック（仮）

> 画面上の名前は **「ねこのアクション２」**。
> [ねこのアクション](https://miyagoshigotono-lgtm.github.io/shobon/)（2D・別リポジトリ `shobon`）の続きという位置づけで、
> **入り口は向こうのタイトル画面にまとめてある**。こちらのステージ選択からも「タイトルへ」で戻れる。
> リポジトリ名と SPEC 上の呼び名は `black-cat-athletic` / 黒猫アスレチックのまま。

猫として空間を攻略する3Dアスレチック。仕様は [SPEC.md](SPEC.md) を参照。
**このプロジェクトを引き継ぐとき（新しいセッション・別のモデル）は、まず [HANDOFF.md](HANDOFF.md) を読んでください。**
3ステージすべてをスタートからゴールまで遊べる。見た目は写実調で、質感も毛並みも計算で作っている。

- 3話でひとつの物語になっている：第一話「青い傘」（朝の森）→ 第二話「ひるやすみ」（昼の工場）→ 第三話「ただいま」（夕方の家）
- 起動すると表紙が出る。**猫のスキン（8種）**・思い出帖・遊び方・設定（視点・振動・左きき・画質など）もここから。選んだ内容はこの端末に残る
- URL に `?stage=<id>` を付けると選択画面を飛ばして直接開ける：`forest` / `factory` / `house` / `proto`（検証コース）

## 必要なもの

- Node.js 24 以上（検算スクリプトが Node の TypeScript 直接実行を使うため）

## 開発

```bash
npm install
npm run dev            # http://localhost:5173 （同じWi-Fiのスマホからは表示される Network のURLで開く）
npm run verify:course  # 全ステージの寸法・高さ・接地・ルートの検算
npm run build          # 型チェック＋本番ビルド（dist/）
```

開発サーバーでステージを開き、ブラウザのコンソールで `runRouteTests()` を実行すると、自動操作で通して結果を表示する（開発時のみ）。3ステージ×3本の計9本と、登れてはいけない所の確認。
一度の読み込みで通るのは1回だけ（ギミックの状態が残るため、2回目は再読み込みしてから実行する）。

- PC：画面をクリックで操作開始（WASD 移動 / **Shift 歩く** / マウス 視点 / Space ジャンプ / **左クリック・E 爪** / Esc 解除）
- スマホ（横向き）：左側のスティックを**浅く倒すと歩き、深く倒すと走り**。右側をなぞると視点、2本指でつまむとカメラの距離、右下のボタンでジャンプ・爪（押したままずらしても視点が動く）
- **猫はふだん走っている（3.0 m/s）**。歩く操作の間だけ 1.0 m/s になる。走っている勢いはそのままジャンプに乗るので、跳べる距離は 1.90m と 0.63m の二択（高さは 1.0m で共通）。細い枝・梁・棚は歩いて渡る
- 登る：ツタや金網に**体を押し当てるだけ**で張り付いて登れる（爪は不要）。ジャンプで後ろへ飛び降り、上まで登ると乗り越え、下まで降りると四つ足に戻る
- 爪：何にでも引っかいて爪痕が付く。ドアは押すたびに開閉し、ゴールの段ボールは爪でクリア
  - 森：裏庭から板塀を越え、沢と大クスノキ・石垣を登って、**石垣の上の猫神社**へ。塀の越え方は3通り、石垣は2通り
  - 工場：シャッターの下（0.4 だけ開いている）をくぐって中へ。棚を交互に跳んで登り、**天井クレーンの荷に乗って**北へ渡る（機械の頭づたいでも行ける）。壁の外の庇を伝って事務所の窓から入り、机のキーボードで寝る
  - 家：縁側のある日本の家。網戸のすき間か**床下**から入り、棚・麻ひもの柱・ふすまの奥の箱階段のどれかで2階へ。梁から梁へ跳んで猫ベッドへ
  - 登れる物（押し当てて登る）：ツタ・麻ひもの柱（検証コースには金網）
  - ギミック（可逆）：ドアとふすまの開閉、天井クレーン、箪笥の引き出し
  - ステージの最初にゴールを見せる演出が入る（画面を触る・クリック・キーで飛ばせる）
  - 画面右上のボタン（または P キー）で一時停止。「つづける」「最初から」「もくじへ」と設定・遊び方が選べる
  - クリアすると結びの文が流れ、「つぎの話へ」で進める。クリアと「においの記憶」（各話5つ）はこの端末に記録され、表紙に出る
  - 検証コース：開始地点から後ろ側に、自立した金網・金網付きの登り台（高さ 2m）・ドア付きの小部屋がある
- 調整パネルは廃止した（値は src/player/CatParams.ts）
- 45°より急な面には立てない（岩の丸い側面や止まっているコンベアは、ジャンプを連打しても登れず滑り落ちる）。低い段差は歩いて乗り越える
- 性能表示（FPS・座標など）は URL に `?debug=1` を付けたときだけ出る

> iOS でホーム画面に追加（PWA）して確認するには https が必要なため、GitHub Pages 上で確認する。

## GitHub Pages へのデプロイ

1. GitHub でリポジトリを作成し、このフォルダを `main` ブランチとして push する
2. リポジトリの Settings → Pages → Build and deployment の Source を **GitHub Actions** にする
3. `main` へ push するたびに `.github/workflows/deploy.yml` が検算・ビルド・公開を行う

公開URLは `https://<ユーザー名>.github.io/<リポジトリ名>/`。
サブパス（`base` / マニフェストの `start_url`・`scope` / Service Worker のスコープ）は、
ビルド時に `GITHUB_REPOSITORY` からリポジトリ名を読み取って自動でそろえるため、リポジトリ名を後から決めても設定変更は不要。

## 構成

```
src/
├─ main.ts                 起動（RAPIER.init() → Game）
├─ core/     Game（固定60Hz物理＋可変描画）、Physics（Rapier World）
├─ player/   CatController（キネマティック・キャラクターコントローラー）、CatView、CatParams（調整値）
├─ camera/   PlayCamera（三人称・めり込み対策）、IntroCamera（導入演出。通る点は introPoints）、CameraRig（切り替え）
├─ input/    InputState（共通入力）、KeyboardMouseInput、TouchInput
├─ story/    物語の文（story）と、においの記憶（MemorySystem）
├─ render/   光・空気（atmosphere）、質感（surfaces・looks）、面の描き込み（details・pen）、話の小道具（scenery）、町並み（town）、際の影（contact）、草木、画質
├─ ui/       TouchControls、OrientationOverlay、StageSelect（表紙）、Door（話の扉）、StoryCaption、Panel（設定など）、ClearOverlay、PauseMenu、DebugHud（?debug=1 のときだけ）
├─ interact/ 爪の仕組み（InteractionSystem、爪痕、対象：Climbable・Door・Goal・Dish・Switch・Carrier・Conveyor・Movable、registry）
├─ stages/   ステージの型・形の計算（geometry）・組み立て・選択、forest/・factory/・house/（配置データ）
├─ dev/      開発時だけ使う道具（ルートの自動テスト）
└─ greybox/  検証コース（本番コードとは分離・使い捨て前提）
scripts/verify-course.ts   コースの数値検算
```
