# Japan Support Blogs monorepo

日本のサポート チームが運営する 4 つの GitHub Pages ブログについて、記事、画像、Hexo 設定、共通テーマを一元管理するリポジトリです。

- 中央リポジトリ: <https://github.com/japan-ai-support-blogs/blog-monorepo>
- GitHub Organization: `japan-ai-support-blogs`
- 既定ブランチ: `main`
- 公開範囲: Public

## 重要な運用方針

このリポジトリを、すべての記事と画像の **正本 (source of truth)** とします。

- 新規記事、記事修正、画像追加は `content/` 配下で行います。
- 旧 Base Repository は、既存 URL と画像配信を維持するためのミラーです。原則として直接編集しません。
- Blog Repository は Hexo の生成物を置く公開先です。手作業で編集しません。
- 公開サイト URL、記事 URL、画像 URL は統合前から変更しません。
- 旧リポジトリを誤って変更した場合は、同期前に中央リポジトリへ取り込みます。

## サイトとリポジトリの対応

| Product | Site key | 中央の記事ソース | Base Repository (ミラー) | Blog Repository (生成物) | Public Site URL |
|---|---|---|---|---|---|
| Azure AI | `jpaiblog` | `content/jpaiblog.github.io/` | <https://github.com/jpaiblog/jpaiblog.github.io> | <https://github.com/jpaiblog/blog> | <https://jpaiblog.github.io/blog/> |
| Azure IoT | `jpiotblog` | `content/jpiotblog.github.io/` | <https://github.com/jpiotblog/jpiotblog.github.io> | <https://github.com/jpiotblog/blog> | <https://jpiotblog.github.io/blog/> |
| Machine Learning | `jpmlblog` | `content/jpmlblog.github.io/` | <https://github.com/jpmlblog/jpmlblog.github.io> | <https://github.com/jpmlblog/blog> | <https://jpmlblog.github.io/blog/> |
| Windows Driver Kit | `jpwdkblog` | `content/jpwdkblog.github.io/` | <https://github.com/jpwdkblog/jpwdkblog.github.io> | <https://github.com/jpwdkblog/blog> | <https://jpwdkblog.github.io/blog/> |

ブログ横断の「Azure AI セキュリティ情報」の原稿は `content/security/` で別管理し、AI ブログでのみ記事本体を公開します。

### 各リポジトリの役割

**中央リポジトリ (このリポジトリ)**

- 記事と画像の正本
- 4 サイト共通の Hexo 依存関係とテーマ
- サイト別設定と favicon
- ビルド、URL 検証、ミラー同期、デプロイ用ツール
- 旧 4 Base Repository から取り込んだ全コミット履歴

**Base Repository (`<site>.github.io`)**

- 中央リポジトリから同期される互換ミラー
- 既存の画像 URL (`https://<site>.github.io/images/...`) を維持
- 直接編集は原則禁止

**Blog Repository (`<site>/blog`)**

- `npm run deploy` が生成済み HTML、CSS、JavaScript を配置する公開先
- 人が直接編集する場所ではない
- 直接変更しても、次回デプロイで中央リポジトリからの生成物に置き換わる

## ディレクトリ構成

- `content/`: 製品別の記事と画像。旧 4 Base Repository の全履歴を保持
- `content/security/`: ブログ横断のセキュリティ記事の正本。通常のブログ記事とは分けて管理
- `sites/`: サイト別 Hexo 設定と favicon
- `themes/material-flow/`: 4 サイト共通テーマ
- `scripts/`: Hexo 実行時の互換フィルター
- `tools/`: ビルド、検証、同期、デプロイ用コマンド
- `baselines/`: 統合前から存在する公開ファイル パス一覧
- `.build/`: ビルド用一時ファイル (Git 管理外)
- `dist/`: 生成済みサイト (Git 管理外)

## 全ブログ共通の索引表示

4 ブログすべてで索引と本文見出しに `1.`、`1.1`、`1.2` のような同じ階層番号を表示します。見出し先頭に同じ章番号が書かれている場合は重複させません。本文見出しの装飾 `#` は表示せず、番号に置き換えます。原稿の見出し構造・インライン装飾・索引の字下げ・既存の見出しリンクは維持します。番号は見出し階層と掲載順から生成するため、章は同じ見出しレベルで記述してください。過去の記事も、各サイトを再ビルド・デプロイすると反映されます。記事の `toc: false` は索引だけを非表示にし、本文見出しの番号は表示します。

## RSS 購読

4 ブログの PC・スマートフォンのメニューに「RSS」を表示し、各サイトの既存の `atom.xml` にリンクします。フッターの RSS アイコンも `/blog/atom.xml` にリンクします。形式は Atom で、一般的な RSS リーダーで購読できます。ブログ全体のフィードは従来どおり最新 20 記事です。

Azure AI セキュリティ情報には言語別の専用フィードを生成します。

- 日本語: <https://jpaiblog.github.io/blog/security/atom.xml>
- 英語: <https://jpaiblog.github.io/blog/en/security/atom.xml>

それぞれの専用一覧に購読リンクを表示し、一覧とセキュリティ記事の HTML に対応するフィードの自動検出リンクを追加します。専用フィードは `series: ai-security` の定期号・臨時号・実践ガイドのみを対象とし、言語を混在させず、掲載期限内の全記事を配信します。期限切れの号と下書きは除外し、実践ガイドは常設です。公開予定の記事は既存の `future` 設定に従います。対象記事がない場合も空の有効な Atom フィードを生成します。IoT・ML・WDK に専用フィードや記事本体は複製しません。更新・期限の反映には再ビルド・デプロイが必要です。

## 初期セットアップ

```powershell
git clone https://github.com/japan-ai-support-blogs/blog-monorepo.git
cd blog-monorepo
npm ci
npm run build
npm run verify:urls
```

Node.js、npm、Git for Windows が必要です。

## 通常の記事更新

### 1. 中央リポジトリを最新化

```powershell
git pull --ff-only
```

### 2. 記事または画像を編集

例: Azure AI の記事を追加する場合

```text
content/jpaiblog.github.io/New-AzureAI-Article.md
```

画像も同じサイトのディレクトリへ追加します。

```text
content/jpaiblog.github.io/images/New-AzureAI-Article/image01.png
```

既存画像 URL を維持する場合の記述例:

```markdown
![画面の説明](https://jpaiblog.github.io/images/New-AzureAI-Article/image01.png)
```

### 3. ビルドと確認

```powershell
# 全サイト
npm run build

# または 1 サイトのみ
npm run build:ai
npm run build:iot
npm run build:ml
npm run build:wdk

# 公開パスとリンクを検証
npm run verify:urls
```

既存記事の修正のみで URL が変わらない場合、`verify:urls` はそのまま成功します。

新規記事などで公開パスを意図的に追加・削除した場合、`verify:urls` は安全のため一度停止します。生成された `dist/` を確認した後、対象サイトのベースラインだけを更新し、その差分をレビューします。

```powershell
npm run capture:baseline -- jpaiblog
git diff -- baselines/jpaiblog.txt
npm run verify:urls
```

ブラウザで確認する場合:

```powershell
npm run serve -- jpaiblog
```

### 4. 中央リポジトリへ保存

```powershell
git add .
git commit -m "Add Azure AI article"
git push origin main
```

### 5. 旧 Base Repository を同期

```powershell
npm run sync:mirrors
```

同期後、対象の旧 Base Repository で差分を確認し、commit と push を行います。特に画像を追加した場合は、公開記事をデプロイする前に Base Repository へ push してください。

例:

```powershell
git -C ../github/jpaiblog.github.io status
git -C ../github/jpaiblog.github.io add --all
git -C ../github/jpaiblog.github.io commit -m "Sync from blog monorepo"
git -C ../github/jpaiblog.github.io push
```

### 6. 公開

```powershell
# 1 サイト
npm run deploy -- jpaiblog

# 全サイト
npm run deploy
```

デプロイ処理は公開前に `verify:urls` を実行します。既存の公開パスに増減がある場合は自動的に停止します。

`npm run deploy` は `.build/deploy/<site>/` のサイト別クローンで公開先の履歴を取得し、生成物の更新を通常の Git push で追加します。強制 push や履歴の書き換えは行いません。未コミット変更・未送信コミット・リモートとの競合がある場合は上書きせず停止します。エラー時は該当クローンの状態を確認し、保存済みの作業を破棄しないでください。旧 `.deploy_git/` は使用しません。内部で強制 push する旧プラグインを避けるため、`hexo deploy` は直接実行せず、このコマンドを使用してください。

```powershell
node --test tools/security.test.js tools/publish-site.test.js
```

## Azure AI セキュリティ情報の運用

定期号・臨時号・実践ガイドの原稿は、ブログ横断の専用フォルダー `content/security/` に追加します。通常記事用の `content/jpaiblog.github.io/` には置きません。ビルド時だけ AI ブログの記事として取り込み、ファイル名・公開日・公開 URL は従来どおり維持します。IoT・ML・WDK に記事本体は複製しません。

通常のトップ記事カードとそのページ送りにはセキュリティ記事を出さず、3 ブログ共通のバナーと専用一覧から案内します。一覧ページのソースは `content/jpaiblog.github.io/_pages/security/index.md`、公開先は <https://jpaiblog.github.io/blog/security/> です。期限内の記事は、AI ブログのタグ・カテゴリ・アーカイブ・RSS・サイト内検索・サイトマップには引き続き掲載します。

AI・IoT・ML の上部メニューには「Security Updates」を常設し、スマートフォンではメニュー内から同じ専用一覧へ移動できます。バナーの表示期限・閉じた状態・有効無効の設定には依存しません。サイト別の `theme_config.menu` で設定し、WDK には追加しません。

ミラー同期時には、`content/security/` の原稿を AI の旧 Base Repository のルートへ合成してコピーし、従来のフラットな構成を維持します。編集元は常に `content/security/` です。通常記事と専用フォルダーに同名の原稿がある場合は、上書きせずエラーにします。

- 定期号は `scaffolds/security-weekly.md` をコピーし、`series: ai-security`、`kind: weekly`、`issue`、`period`、`summary`、公開日時を設定します。ファイル名（または `slug`）は公開後に変更しません。
- 臨時号は `kind: emergency`、実践ガイドは `kind: guide` と `reviewed`（最終確認日）を指定します。ガイドは常設で、6 か月ごとに内容を見直します。
- 定期号・臨時号は既定で公開 90 日後に掲載終了となります。`expires` に日数を指定すると変更できます。終了後も本文と URL は維持し、noindex と最新情報への案内を付け、トップ・タグ・カテゴリ・アーカイブ・RSS・サイトマップ・検索から除外します。
- バナーはブラウザーの現在日時で判定します。臨時号（14 日以内）を定期号（30 日以内）より優先し、該当する号がなければ非表示です。新着ガイドは 14 日間、号に併記します。閉じた号は端末の localStorage に保存され、新しい号で再表示されます。JavaScript 無効時は表示しません。
- 記事の固定索引は表示中のバナーの下に配置し、スクロール・画面幅・バナーの高さ変更に追従します。バナーを閉じた場合や画面外へスクロールした場合は通常の位置に戻ります。
- `sites/<site>/_config.yml` の `security_banner: true` で有効にします。既定は無効で、AI・IoT・ML のみ有効、WDK は無効です。
- `npm run build`、`npm run serve -- <site>`、`npm run deploy` は実行のたびに `content/security/` の記事から `.build/security-feed.json` を再生成します。プレビューもサイト別の作業領域を準備して Hexo のキャッシュを消してから起動します。記事を編集したらプレビューを再起動してください。
- 現在の `future: true` 設定では公開予定の記事も専用一覧・タグ・RSS 等に表示されますが、バナーは公開日時になるまで表示されません。下書きの公開承認・技術的確認は、デプロイ前に別途行ってください。

新しい号を追加したら `npm run build` → `npm run verify:urls` で差分を確認します。新規 URL による停止は想定どおりです。人が差分をレビューしてから対象サイトの `capture:baseline` を実行してください。

初回の共通テーマ変更は 4 サイトすべてにデプロイし、以後の号の追加時は **AI・IoT・ML の 3 サイトを必ずビルド・デプロイ**してください（WDK の再デプロイは不要です）。手動デプロイのため、期限による一覧・noindex 等の更新には週 1 回程度の再ビルド・デプロイが必要です。期限切れでページ数が減る場合も URL 差分をレビューします。バナー自体は再デプロイしなくても期限で消えます。

```powershell
node --test tools/security.test.js
npm run build
npm run verify:urls
# 差分のレビュー・ベースライン承認後にのみ実行
npm run deploy -- jpaiblog
npm run deploy -- jpiotblog
npm run deploy -- jpmlblog
```

### 初回公開（2026 年 12 月 14 日先行公開、記事日付は 12 月 16 日）の確認事項

1. 最終原稿と公開承認を確認し、MSRC などの出典に公開直前の追加更新がないか再確認します。SDK の記載は筆者が検証した版であり、最新版という意味ではありません。公開資料の照合だけで Azure 上の実機再検証が済んだとは扱いません。
2. `date` は公開予約機能ではありません。現在の `future: true` では記事本文・一覧・RSS 等が予定日時前でも生成されます。今回は承認済みの先行公開として 12 月 14 日に公開し、2 記事の日付・URL は 12 月 16 日のまま維持します。通常トップの常設メニューから一覧へ移動でき、バナーは記事日付の **12 月 16 日 9:00 JST から表示**されます。今後も先行公開を行う場合は、原稿と公開時期の承認を別途確認してください。
3. `node --test tools/security.test.js`、`npm run build`、`npm run verify:urls` を実行します。初回の承認対象は AI 11・IoT 3・ML 3 の合計 17 パス追加、削除なし、WDK のパス変更なしです。これ以外の差分が出た場合は停止して再レビューします。
4. 中央リポジトリの変更をレビュー・保存してから、通常の手順でミラーを同期します。初回は記事だけでなく一覧ページの `_pages/security/` も同期対象です。公開用コピーと元の下書きを取り違えないでください。
5. 初回は共通テーマの反映のため `npm run deploy` で 4 サイトを公開します。上記の 3 サイト別コマンドは、2 号目以降の記事更新用です。
6. 公開後は AI・IoT・ML の常設メニュー、各記事・一覧へのリンク、スマートフォン表示、および WDK にバナーがないことを確認します。先行公開時は AI・IoT・ML でもバナーが表示されないのが正常です。12 月 16 日以降はバナーと閉じる操作も確認します。localStorage はサイトごとに保存されるため、閉じた状態もサイト別に確認します。

ローカルのレイアウト確認用サンプルは公開予定日時を再現しています。日時の固定や localhost へのリンク差し替えはサンプル用サーバーだけで行い、`dist/` と公開用ソースには含めません。

### 日本語・英語の切り替え

Google Search Console の取得エラー切り分け用に `/blog/security-sitemap.xml` を出力します。XML 宣言・`urlset`・`loc` のみの最小構成で、日英の専用一覧と掲載期限内のセキュリティ記事（常設ガイドを含む）を列挙します。既存のサイトマップは変更しません。Search Console へ `security-sitemap.xml` を送信して既存サイトマップとの取得結果を比較してください。これは診断用で、Google の取得・インデックス登録を保証するものではありません。

- FQDN は共通の `jpaiblog.github.io` です。日本語一覧は `/blog/security/`、英語一覧は `/blog/en/security/`。日本語の記事 URL は変更しません。
- 英語原稿も `content/security/` に置き、ファイル名を `<日本語原稿名>-en.md` とします。両言語に同じ `translation_key` と、それぞれ `lang: ja` / `lang: en` を指定します。英語原稿には `permalink: en/YYYY/MM/DD/<日本語記事のslug>/` を明記します（先頭に `/blog/` は付けません）。
- 翻訳は原稿として管理します。ブラウザー翻訳や外部の翻訳サービスは使いません。公開前に内容をレビューし、元記事を更新した場合は英語版も確認してください。検証結果・コード・対象範囲の意味を翻訳時に変更しないでください。
- 翻訳ペアの種類・公開日時・掲載期限は揃えます。ビルド時に不一致や同じ言語の重複を検出すると停止します。翻訳をまだ用意していない記事には、その言語への記事切替リンクは表示しません。
- 一覧と記事の「日本語 / English」は対応するページへの通常のリンクで、JavaScript が無効でも使えます。`lang` と相互の `hreflang` も出力します。専用一覧と前後の号リンクは言語ごとに分け、期限切れ後も翻訳ペアの切替は維持します。
- バナーは英語ページでは英語、日本語ページでは日本語を表示します。通常ブログでは最後に選んだ言語をサイトごとの localStorage から読みます。初期値は日本語で、未翻訳の号を別言語として自動表示することはありません。言語を変えても同じ号の「閉じる」状態は共有します。
- 言語切替はセキュリティ記事・専用一覧・バナーが対象です。通常記事・共通ヘッダー・サイドバーなどブログ全体を英語化するものではありません。WDK にはセキュリティの UI を追加しません。
- 新しい英語版は URL 追加を伴います。`npm run build` → `npm run verify:urls` の差分を確認し、人が承認してからベースラインを更新・公開します。

## GitHub Web から中央の記事を編集した場合

GitHub の Web 画面で `content/` 配下を変更しても構いません。その後、デプロイ PC で必ず中央リポジトリを取得してから作業します。

```powershell
git pull --ff-only
npm run build
npm run verify:urls
npm run sync:mirrors
```

## 旧 Base Repository を変更した場合

旧 Base Repository の変更は、中央リポジトリへ自動反映されません。

`sync:mirrors` は次を検出すると、上書きせずに停止します。

- 旧ローカル リポジトリに未コミット変更がある
- ローカル ブランチが remote より ahead / behind している
- local と remote が分岐している
- 前回同期時から旧コンテンツだけが変更されている

### 誤って変更した場合の復旧

まず、中央リポジトリの作業ツリーを clean にします。**先に `sync:mirrors` を実行しないでください。**

```powershell
git status

# 例: 旧 AI Base Repository の master を全履歴付きで取り込む
npm run import:legacy -- jpaiblog

npm run build
npm run verify:urls
git push origin main

# 中央への取り込み後にミラーを再同期
npm run sync:mirrors
```

`import:legacy` は `git subtree pull` を使用します。旧側で作成されたコミット履歴も中央リポジトリへ保持されます。

サイト キーは次のいずれかです。

- `jpaiblog`
- `jpiotblog`
- `jpmlblog`
- `jpwdkblog`

## Blog Repository を変更した場合

Blog Repository は生成物の公開先です。変更しても中央ソースへは取り込まれず、次回デプロイで上書きされます。

必要な修正は、内容に応じて次で行います。

- 記事・画像: `content/<repository>/`
- サイト固有設定: `sites/<site>/`
- 共通表示・動作: `themes/material-flow/`

## 管理メニュー

Windows では、ワークスペース ルートの `blogmanagement.bat` から統合メニューを利用できます。

```text
1. Build all sites
2. Verify public URLs
3. Sync content to legacy mirror repositories
4. Deploy all sites
5. Preview a site
6. Import accidental changes from a legacy repository
```

旧方式が必要な場合に限り、ワークスペース ルートの `blogmanagement-legacy.bat` を使用します。

## URL 互換性と安全機能

- `baselines/*.txt` に統合時点の公開ファイル パスを保存
- `npm run verify:urls` で生成結果とベースラインを比較
- URL 差分がある場合、デプロイを自動停止
- `sync:mirrors` は全ミラーの安全確認が完了してからコピーを開始
- OneDrive 環境で停止しやすい Git auto-GC / maintenance はローカル設定で無効化

意図して URL を追加または削除する場合は、生成結果、影響、必要なリダイレクト方針を確認した後に限り、対象サイトのベースラインを更新します。

```powershell
npm run capture:baseline -- jpaiblog
git diff -- baselines/jpaiblog.txt
```

`npm run verify:links` は、統合前の生成物が `../hexo/<site>.github.io/.deploy_git` に存在する移行・回帰確認用PCでのみ使用します。通常の記事追加では、新しいページが比較元に存在しないため実行しません。

## 統合時に行った互換修正

公開パスを維持したまま、旧環境の非決定的な生成結果を次のように固定しています。

- 同日公開の ML 2 記事について、前後リンクを決定的に生成
- `Azure Machine Learning Studio (Classic)` / `(classic)` を既存の大文字カテゴリ URL へ統一
- WDK の `Printer` / `printer` を既存の小文字タグ URL へ統一
- 旧 Markdown renderer の違いによる見出しアンカーをサイト別互換フィルターで再現

## 履歴

旧 4 Base Repository の `master` ブランチは、`git subtree add` を使用して squash せずに取り込んでいます。統合前の各 HEAD コミットは、中央リポジトリの `main` ブランチから到達できます。
