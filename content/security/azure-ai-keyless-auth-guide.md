---
title: Azure OpenAI / Foundry の「キー認証をやめる」実践ガイド ― disableLocalAuth とマネージド ID への移行手順
date: 2026-12-16 09:00:00
series: ai-security
lang: ja
translation_key: azure-ai-keyless-auth-guide
kind: guide
reviewed: 2026-12-13
summary: disableLocalAuth とマネージド ID への移行手順
tags:
  - Azure OpenAI
  - Microsoft Foundry
  - Security
  - Azure AI セキュリティ情報
  - Microsoft Entra ID
---

こんにちは、Azure AI サポートチームの望月です。

本記事では、Azure OpenAI（Microsoft Foundry のモデル）を含む Foundry Tools（旧 Azure AI services）のリソースで、**API キーによる認証（ローカル認証）を無効化し、Microsoft Entra ID とマネージド ID による認証へ移行する手順**をまとめます。

「キーは Key Vault に入れているから大丈夫」と考えている方も、ぜひ最後までお読みください。キーを使い続ける限り、キーが漏れるリスクはなくなりません。

<!-- more -->

---

## 1. なぜ今、キー認証をやめるべきか

### 漏えいした認証情報で AI サービスが不正利用される被害が増えている

JPCERT/CC は 2026 年 12 月 10 日、ブログ記事「[攻撃者によるAIリソースの悪用](https://blogs.jpcert.or.jp/ja/2026/12/ai_resource_hijacking.html)」を公開しました。記事のポイントは次のとおりです。

- 漏えいした認証情報を使って LLM サービスが大量に使われ、**数百万円規模の利用料金が請求される事例の報告が増えている**。
- 攻撃に使われたサーバーには、複数のクラウド事業者・LLM 事業者に接続するための設定が残されていた。攻撃者は特定のサービスに限らず、使えるものは何でも使おうとしている可能性がある。
- 対策の筆頭として、**有効期間の長いアクセスキーを減らし、可能な場合は一時的な認証情報やマネージド ID を使うこと**が挙げられている。

### API キーの弱点

Azure OpenAI の API キーには、次のような特徴があります。

| 観点 | API キー（ローカル認証） | Entra ID（マネージド ID など） |
|---|---|---|
| 有効期間 | 再生成するまで無期限 | 短時間で失効するアクセス トークン |
| 権限の粒度 | リソース全体に対する推論アクセス | Azure RBAC のロールで制御できる |
| 「誰が使ったか」 | キーを持っていれば誰でも同じ扱い | ID ごとに区別して記録できる |
| 漏えいの経路 | ソースコード、設定ファイル、チャット、CI ログなど | アプリにシークレットを保存しない（マネージド ID の場合） |
| 条件付きアクセスなど | 適用できない | 開発者アカウントには適用できる |

マネージド ID は Azure が作成し、資格情報のローテーションも Azure が行うため、**利用者が保存・ローテーションするシークレットがそもそも存在しません**（[Microsoft Learn: Entra ID 認証の構成](https://learn.microsoft.com/en-us/azure/foundry-classic/openai/how-to/managed-identity)）。

> 💡 キーを Key Vault に保管するのは良い取り組みですが、アプリがキーを取り出して使う以上、メモリやログ、設定ミスなどから漏れる経路は残ります。キーを「安全に保管する」のではなく、**キーそのものを使えなくする**のが本記事のゴールです。

---

## 2. 移行の全体像

いきなりキーを無効化すると、キーで接続しているアプリが止まります。次の 5 つのステップで、影響を確認しながら進めることをお勧めします。

```
STEP 1  現状把握      どのアプリ・人がキーを使っているかを洗い出す
STEP 2  権限付与      マネージド ID / 開発者にロールを割り当てる
STEP 3  コード修正    キー指定をトークン取得に置き換えてデプロイ
STEP 4  キー無効化    disableLocalAuth=true に設定し、旧キーが拒否されることを確認
STEP 5  再発防止      Azure Policy で新しいリソースにも強制する
```

---

## 3. STEP 1：現状把握

まず、キーを使っている箇所を洗い出します。

- **コード・設定の棚卸し**: リポジトリや App Service／Functions のアプリ設定、Key Vault のシークレットから、`api-key`、`AZURE_OPENAI_API_KEY`、`AzureKeyCredential` などの文字列を検索する。
- **キーを取得している人・仕組みの確認**: アクティビティ ログで、キーの一覧取得操作（`Microsoft.CognitiveServices/accounts/listKeys/action`）を誰が実行しているかを確認する。英語表示では「List Keys」と表示されます（操作名の大文字・小文字は `listKeys`／`listkeys` のように揺れることがあるため、フィルターでは注意してください）。
- **現在の設定の確認**: PowerShell の `Get-AzCognitiveServicesAccount` でリソースを取得し、`DisableLocalAuth` プロパティを確認する。`true` であれば、ローカル認証は無効化済みです（[Microsoft Learn: ローカル認証の無効化](https://learn.microsoft.com/en-us/azure/ai-services/disable-local-auth)）。

> ⚠️ 前提条件：Entra ID 認証を使うには、リソースに**カスタム サブドメイン**（リソース固有のエンドポイント）が必要です。リージョン共通のエンドポイント（`https://<region>.api.cognitive.microsoft.com` など）ではトークン認証を使えません。Azure ポータルの「キーとエンドポイント」などに表示される、`https://<リソース名>.openai.azure.com` や `https://<リソース名>.cognitiveservices.azure.com` 形式のエンドポイントに切り替えてください。
>
> 筆者の検証（Language リソース）では、リージョン共通のエンドポイントにトークンを送ると **400 BadRequest**（「Please provide a custom subdomain for token authentication, otherwise API key is required.」）が返り、同じトークンをリソース固有のエンドポイントに送ると 200 になりました。返るステータスは 401 とは限らないため、本文のメッセージで判断してください。また、作成時にサブドメイン名を指定しなかったリソースでも、リソース固有のエンドポイントが自動で用意されている場合があります。テンプレートの設定値だけで判断せず、サービスが示すエンドポイントを確認してください。

---

## 4. STEP 2：ロールを割り当てる

推論 API を呼び出す ID に、Azure OpenAI リソースのロールを割り当てます。

| 呼び出し元 | 使う ID | 割り当てるロール（例） |
|---|---|---|
| Azure 上のアプリ（App Service、Functions、Container Apps、VM など） | マネージド ID | Cognitive Services OpenAI User（Foundry で OpenAI 以外のモデルも使う場合は Cognitive Services User） |
| 開発者のローカル環境 | 開発者本人のアカウント（`az login`） | Cognitive Services OpenAI User（Foundry で OpenAI 以外のモデルも使う場合は Cognitive Services User） |
| Azure 外のホスト、CI/CD | サービス プリンシパル（できればワークロード ID フェデレーション） | 必要最小限のロール |

> ⚠️ **Foundry リソースの場合のロールに注意**: Microsoft Learn では、DeepSeek など OpenAI 以外のモデルを Entra ID 認証で呼び出す場合に「Cognitive Services User」を割り当てるよう案内しています。必要なロールは呼び出すエンドポイントや API によって異なる場合があるため、**実際に使う API で、割り当てたロールで呼び出せることを確認してください**。
>
> また、管理用の組み込みロール **Owner（所有者）** や **Contributor（共同作成者）** だけでは、Entra ID のトークンで推論 API を呼び出せません。筆者の検証では、Owner だけ・Contributor だけを割り当てたマネージド ID は、いずれも推論が 401 になりました（同じ Owner の ID でも、リソース情報の取得などの管理操作は成功します）。「Owner だから何でもできる」わけではなく、管理の権限と推論（データ）の権限は別物です。なお、Contributor は名前が似ている「Cognitive Services OpenAI Contributor」とは別のロールなので、正式名で確認してください。

ID の選び方は次のとおりです。

- **システム割り当てマネージド ID**: 1 つのリソースだけがアクセスする場合。
- **ユーザー割り当てマネージド ID**: 複数のリソースが同じアクセスを必要とする場合や、リソースを作る前にロールを割り当てておきたい場合。

Azure CLI で割り当てる例です。

```bash
# アプリのマネージド ID（プリンシパル ID）にロールを割り当てる
az role assignment create \
  --assignee <マネージド ID のプリンシパル ID> \
  --role "Cognitive Services OpenAI User" \
  --scope /subscriptions/<サブスクリプション ID>/resourceGroups/<RG 名>/providers/Microsoft.CognitiveServices/accounts/<リソース名>
```

> ⚠️ ロールの割り当てが反映されるまでには時間がかかります（Microsoft Learn では 5 分程度が目安とされています）。割り当て直後に 401 や 403 が返る場合は、少し待ってから再試行してください。
>
> ⚠️ 推論用のロールにも、管理プレーンの**読み取り**権限は含まれます。たとえば「Cognitive Services OpenAI User」にはリソース配下の読み取り（`Microsoft.CognitiveServices/*/read`）が含まれ、デプロイ一覧を取得できます。一方、デプロイの作成・更新・削除などの**変更操作**には、Cognitive Services Contributor などの別のロールが必要です。なお「Cognitive Services User」にはキーの一覧取得などの管理アクションも含まれるため、「OpenAI 以外のモデルを使うから付ければよい」ではなく、範囲を理解したうえで割り当ててください。

---

## 5. STEP 3：コードを書き換える

ポイントは、**キーの代わりに Entra ID のアクセス トークンを取得して送る**ことです。Azure Identity ライブラリの `DefaultAzureCredential` を使うと、ローカルでは `az login` のセッションを、Azure 上ではマネージド ID を自動で使うため、**同じコードがどちらの環境でも動きます**。

### Python（OpenAI ライブラリ + v1 エンドポイント）

```bash
pip install openai azure-identity
```

**変更前（キー認証）**

```python
from openai import OpenAI
import os

client = OpenAI(
    base_url="https://YOUR-RESOURCE-NAME.openai.azure.com/openai/v1/",
    api_key=os.environ["AZURE_OPENAI_API_KEY"],   # ← キーを使っている
)
```

**変更後（Entra ID 認証）**

```python
from openai import OpenAI
from azure.identity import DefaultAzureCredential, get_bearer_token_provider

token_provider = get_bearer_token_provider(
    DefaultAzureCredential(),
    "https://ai.azure.com/.default",
)

client = OpenAI(
    base_url="https://YOUR-RESOURCE-NAME.openai.azure.com/openai/v1/",
    api_key=token_provider,   # ← キーではなく「トークンを返す関数」を渡す
)

response = client.chat.completions.create(
    model="YOUR-DEPLOYMENT-NAME",   # モデル名ではなくデプロイ名
    messages=[{"role": "user", "content": "こんにちは"}],
)
print(response.choices[0].message.content)
```

> 💡 **なぜ `api_key` にトークンを渡すの？**
> キーレスなのに `api_key` という引数を使うため、混乱しやすいポイントです。`api_key` は文字列のほかに関数も受け付けます。関数を渡すと、クライアントはリクエストのたびにその関数を呼んで最新のアクセス トークンを取得し、`Authorization` ヘッダーに Bearer トークンとして付けます。API キーは作成も保存も送信もされません。トークンのキャッシュと更新は `get_bearer_token_provider` が自動で行います。

> 📝 以前のサンプルでは、トークンのスコープに `https://cognitiveservices.azure.com/.default` が使われていました。筆者の検証（v1 エンドポイントでのチャット呼び出し）では、どちらのスコープでも同じ結果になりました。新しく書くコードでは、Microsoft Learn の最新のサンプルに合わせて `https://ai.azure.com/.default` を使うことをお勧めします。

**ユーザー割り当てマネージド ID を使う場合**は、どの ID を使うかを指定する必要があります。

```python
from azure.identity import ManagedIdentityCredential, get_bearer_token_provider

token_provider = get_bearer_token_provider(
    ManagedIdentityCredential(client_id="YOUR-USER-ASSIGNED-CLIENT-ID"),
    "https://ai.azure.com/.default",
)
```

ローカルと同じコード（`DefaultAzureCredential`）のまま使いたい場合は、Azure 側のホストに環境変数 `AZURE_CLIENT_ID` を設定してください。

> 💡 **本番環境では、使う資格情報を固定することをお勧めします。**
> `DefaultAzureCredential` は複数の資格情報を順番に試し、最初に取得できたものを使います。開発時には便利ですが、本番環境では環境の状態によって使われる資格情報が変わることになります。筆者の検証中にも、Azure CLI の既定のサインイン先が別のテナントに変わったことで、`DefaultAzureCredential` が別テナントのトークンを取得し、HTTP 400（トークンとリソースのテナント不一致）になる場面がありました。Microsoft Learn では、本番環境では `ManagedIdentityCredential` のような特定の資格情報を使うか、`ChainedTokenCredential` で使ってよい資格情報だけを並べる方法を推奨しています。
>
> ```python
> # 本番環境の例: マネージド ID だけを使う
> from azure.identity import ManagedIdentityCredential, get_bearer_token_provider
>
> token_provider = get_bearer_token_provider(
>     ManagedIdentityCredential(),   # ユーザー割り当ての場合は client_id を指定
>     "https://ai.azure.com/.default",
> )
> ```

### C#（Azure.AI.OpenAI）

```csharp
using Azure.AI.OpenAI;
using Azure.Identity;

// 変更前: new AzureOpenAIClient(new Uri(endpoint), new AzureKeyCredential(key));
var client = new AzureOpenAIClient(
    new Uri("https://YOUR-RESOURCE-NAME.openai.azure.com/"),
    new DefaultAzureCredential());

var chat = client.GetChatClient("YOUR-DEPLOYMENT-NAME");
var result = await chat.CompleteChatAsync("こんにちは");
Console.WriteLine(result.Value.Content[0].Text);
```

### JavaScript / TypeScript（openai + @azure/identity）

```typescript
import { AzureOpenAI } from "openai";
import { DefaultAzureCredential, getBearerTokenProvider } from "@azure/identity";

const azureADTokenProvider = getBearerTokenProvider(
  new DefaultAzureCredential(),
  "https://ai.azure.com/.default"
);

// 変更前: new AzureOpenAI({ apiKey: process.env.AZURE_OPENAI_API_KEY, ... })
const client = new AzureOpenAI({
  endpoint: "https://YOUR-RESOURCE-NAME.openai.azure.com/",
  azureADTokenProvider,
  apiVersion: "2024-10-21",
  deployment: "YOUR-DEPLOYMENT-NAME",
});

const result = await client.chat.completions.create({
  model: "YOUR-DEPLOYMENT-NAME",
  messages: [{ role: "user", content: "こんにちは" }],
});
console.log(result.choices[0].message.content);
```

> 📝 筆者は 2026 年 12 月 12 日～13 日に、Python（`openai` 3.19.0／`azure-identity` 1.25.3）、C#（`Azure.AI.OpenAI` 2.1.0／`Azure.Identity` 1.17.1、.NET 8）、JavaScript（`openai` 7.71.0／`@azure/identity` 4.14.1、API バージョン `2024-10-21`）で、上記のコードによる呼び出しが成功することを確認しました。これらは検証時に使用したバージョンであり、最新版を示すものではありません。異なるバージョンを使う場合は、SDK の変更履歴と認証方法を確認してください。

### コードを書く前に、権限だけ確認したいとき

```bash
TOKEN=$(az account get-access-token --resource https://ai.azure.com --query accessToken --output tsv)

curl https://YOUR-RESOURCE-NAME.openai.azure.com/openai/v1/chat/completions \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"model": "YOUR-DEPLOYMENT-NAME", "messages": [{"role": "user", "content": "Hello"}]}'
```

> ⚠️ 取得したトークンを、チャットやチケット、スクリーンショットに貼り付けないでください。短時間で失効するとはいえ、有効な間は認証情報として使えてしまいます。

---

## 6. STEP 4：キーを無効化し、本当に止まったか確認する

すべての呼び出し元を Entra ID 認証に切り替えたら、キーを無効化します。

### 無効化の方法

**PowerShell（既存のリソース）**

```powershell
Connect-AzAccount
Set-AzCognitiveServicesAccount -ResourceGroupName "my-resource-group" -Name "my-resource-name" -DisableLocalAuth $true
```

`-DisableLocalAuth` が認識されないというエラーが出る場合は、`Update-Module -Name Az.CognitiveServices` でモジュールを更新してください。

**Bicep（新規作成・IaC 管理のリソース）**

```bicep
param resourceName string
param location string = resourceGroup().location

resource aoai 'Microsoft.CognitiveServices/accounts@2024-10-01' = {
  name: resourceName
  location: location
  kind: 'OpenAI'   // Foundry リソースの場合は 'AIServices'
  sku: { name: 'S0' }
  properties: {
    customSubDomainName: resourceName
    disableLocalAuth: true
  }
}
```

この例は、`disableLocalAuth` をサポートする管理 API バージョン `2024-10-01` を使用しています（[Microsoft Learn: Bicep リファレンス](https://learn.microsoft.com/en-us/azure/templates/microsoft.cognitiveservices/2024-10-01/accounts)）。`resourceName` にリソース名を指定してください。モデルのデプロイと呼び出し元へのロール割り当ては別途必要です。

### ⚠️ 無効化はすぐには効かない

ここが最も注意すべき点です。Microsoft Learn には次のように書かれています。

- 設定の変更は**コントロール プレーンにはすぐに反映**される。
- しかし、認証を処理する共有ゲートウェイは、**キャッシュされた構成が更新されるまで、以前のキーを受け付け続ける**ことがある。
- 反映は通常数分で終わるが、リージョンや負荷、キャッシュの状態によっては**数時間かかる**ことがある。

筆者の検証では、無効化後 1 分弱で旧キーが拒否されるようになりましたが、これは 1 リージョンでの限られた回数の観測です。設定値が `true` になったことだけで「止まった」と判断せず、次の方法で実際に拒否されることを確認してください。

つまり、「キーが漏れたので disableLocalAuth を true にした。これで安心」とはなりません。**漏えい対応では、キーの再生成（キー 1・キー 2 の両方）も併せて行ってください**。

### 確認方法：旧キーが「キー認証無効」の理由で拒否されることを確かめる

無効化が完了したと判断する前に、次の 3 点を、**同じエンドポイント・同じデプロイ名**で確認してください。

1. 無効化の前に、現在のキーで推論できる（200）ことを確認しておく
2. 無効化の後、**キー 1・キー 2 の両方**が拒否される
3. 同じ対象への Entra ID 認証での呼び出しは成功する（200）

拒否されたかどうかは、**HTTP ステータスだけでなくエラー コードと本文も確認**します。筆者の検証では、それまで使えていたキーは次のように **403** で拒否されました。

```json
{"error": {"code": "AuthenticationTypeDisabled", "message": "Key based authentication is disabled for this resource."}}
```

一方、**401**（「Access denied due to invalid subscription key or wrong API endpoint」）は、キーの値の誤りやエンドポイントの誤りでも返ります。401 だけを見て「無効化が効いた」と判断すると、確認用のキーやエンドポイントを間違えていることに気付けません。

```bash
curl -i https://YOUR-RESOURCE-NAME.openai.azure.com/openai/v1/chat/completions \
  -H "api-key: <旧キー>" \
  -H "Content-Type: application/json" \
  -d '{"model": "YOUR-DEPLOYMENT-NAME", "messages": [{"role": "user", "content": "test"}]}'
# → 403 かつ "AuthenticationTypeDisabled" なら OK。200 が返る場合は、まだ反映待ち
#   401 の場合は、キーやエンドポイントの値が正しいかを見直す
```

> ⚠️ ローカル認証を無効化すると、**キーの一覧取得もできなくなります**（「disableLocalAuth is set to be true」というエラーになります）。確認に旧キーを使う場合は、無効化の前に安全な方法で控えておき、確認が終わったら破棄してください。キーをチャットやチケット、ログに貼り付けないでください。

### 元に戻す場合

問題が起きた場合は、`-DisableLocalAuth $false` で再び有効にできます。ただし、こちらも反映までに時間がかかります。筆者の検証では、設定が `false` になったことを確認した後も、十数分以上キーが 403 で拒否され続けました。反映時間に上限の保証はないため、**切り戻しにも時間がかかる前提で、作業時間帯を決めてください**。

---

## 7. STEP 5：Azure Policy で「キーを使えない状態」を標準にする

個々のリソースで設定しても、新しく作られたリソースがキー有効のままでは意味がありません。組み込みポリシーを使って、サブスクリプションやリソース グループの単位で強制します。

| ポリシー（組み込み） | 効果 | 使いどころ |
|---|---|---|
| Azure AI Services resources should have key access disabled (disable local authentication) | Audit（既定）／ Deny ／ Disabled | まず **Audit** で違反しているリソースを可視化し、移行後に **Deny** に切り替えて新規作成を防ぐ |
| Configure Azure AI Services resources to disable local key access (disable local authentication) | DeployIfNotExists ／ Disabled | 既存リソースを自動で修復する（修復タスクを使う） |

> 💡 1 つ目のポリシーは、Cognitive Services アカウント（Azure OpenAI、Foundry リソースなど）だけでなく、**Azure AI Search** のローカル認証も対象にしています。RAG 構成で AI Search を使っている場合は、AI Search 側のキー認証の扱いも併せて計画してください（AI Search はキーと RBAC の併用モードもあります）。
>
> 筆者の検証では、AI Search でもローカル認証を無効化すると、それまで検索できていた管理キー（プライマリー・セカンダリーの両方）が **401** で拒否され、「Search Index Data Reader」を割り当てたマネージド ID では同じ文書を検索できました。一方、Owner だけを割り当てた ID の検索は 403 でした。AI Search でも、データへのアクセスには **Search Index Data Reader／Contributor** などのデータ用ロールを割り当ててください。キー無効化時に返るステータスはサービスや設定によって異なるため（Foundry Tools では 403、AI Search では 401）、本文の内容とあわせて確認してください。

> ⚠️ いきなり Deny を割り当てると、キー認証を前提にしたテンプレートやツールでのデプロイが失敗します。**Audit → 影響確認 → Deny** の順で進めてください。ポリシーの説明文には、キーを無効化すると動作しない開発用ツールがある旨の記載があります。お使いのポータルやツールが Entra ID 認証で動作することを、事前に確認してください。なお筆者の検証（2026 年 12 月時点）では、キー認証を無効にした Foundry リソースでも、**新しい Foundry ポータル**のプロジェクトから、デプロイ済みモデルのチャット プレイグラウンドを利用できました（推論ロールを持つユーザーで確認）。

> ⚠️ **修復ポリシー（DeployIfNotExists）は、キー設定以外にも影響することがあります。** 割り当てる前に、パラメーターの既定値と、修復で展開されるテンプレートの内容を確認してください。
>
> - 組み込み定義では、パラメーター `publicNetworkAccess` の**既定値が `Disabled`** です。既定値のまま修復すると、パブリック ネットワークからのアクセスが無効になる可能性があります。公開エンドポイントを使い続ける場合は、値を明示して割り当ててください。
> - 筆者の検証環境では、修復の実行後に、対象リソースに付けていた**既存のタグが削除**されました（修復対象外の比較用リソースではタグが保持され、修復後 30 分以上観測してもタグは戻りませんでした）。タグを課金管理や運用の自動化に使っている場合は、修復前後でタグを確認し、必要に応じて付け直す手順を用意してください。
> - 修復には、修復用のマネージド ID と、定義で指定されたロールが必要です。修復タスクの完了までには時間がかかることがあります（検証では十数分）。

Microsoft Defender for Cloud を有効にしている場合は、推奨事項「Microsoft Foundry resources should have key access disabled (disable local authentication)」としても表示されます。

---

## 8. すぐに移行できない場合：キーを定期的にローテーションする

Entra ID 認証に対応していないツールを使っているなど、すぐにはキー認証をやめられない場合もあります。その場合も、キーを使い続ける間は**定期的にキーをローテーション（再生成）**し、万一キーが漏れても使える期間を短くしてください。あわせて、移行の計画を立てておきましょう。

各リソースには 2 つのキー（キー 1・キー 2）があり、サービスを止めずに切り替えられるようになっています。**キーを再生成すると古いキーは使えなくなる**ため、アプリを切り替えてから再生成する順番が重要です。

**手順（キー 1 を使っている場合）**

1. 本番でキー 1・キー 2 の両方を使っている場合は、まずキー 1 だけを使うようにアプリを変更する
2. キー 2 を再生成する（Azure ポータルでリソースの「キーとエンドポイント」を開き、「キー 2 の再生成」を選択）
3. アプリを新しいキー 2 に切り替え、ログなどで、すべての利用者が切り替わったことを確認する
4. キー 1 も同じ手順で再生成する

```bash
# Azure CLI でキー 2 を再生成する例
az cognitiveservices account keys regenerate \
  --resource-group <RG 名> --name <リソース名> --key-name key2
```

> 💡 キーを Key Vault に保管している場合は、Key Vault のシークレットも新しいキーに更新してください。保管場所にかかわらず、再生成された古いキーは使えなくなります。
>
> ⚠️ **再生成の直後に、古いキーがすぐ拒否されるとは限りません。** 筆者の検証では、再生成の完了直後に古いキーで 200 が返り、その後の確認（30 秒〜1 分強後）で 401 になりました。再生成後は、もう一方のキーで正常に呼び出せる状態を保ちながら、**古いキーが拒否されること**と**新しいキーで呼び出せること**の両方を確認してください。

---

## 9. よくあるエラーと対処

| 症状 | よくある原因 | 対処 |
|---|---|---|
| 400 / 401「Please provide a custom subdomain for token authentication」（トークン使用時） | リージョン共通のエンドポイントにトークンを送っている | サービスが示すリソース固有のエンドポイント（`https://<リソース名>.openai.azure.com` など）を使う |
| 401 / 403 `PermissionDenied`（トークン使用時） | ID に推論ロールが割り当てられていない、または反映待ち（筆者の検証では、ロールなし・Contributor のみの ID は 401） | リソースへの推論ロールの割り当てを確認し、数分待って再試行 |
| 400（トークンとリソースのテナント不一致） | 別のテナントのトークンを取得している（`DefaultAzureCredential` が想定外の資格情報を使った場合など） | サインイン先のテナントを確認し、本番では使う資格情報を固定する |
| 403 `AuthenticationTypeDisabled`（キー使用時） | ローカル認証が無効化されている（想定どおりの拒否） | Entra ID 認証に切り替える |
| 401 Access denied due to invalid subscription key（キー使用時） | キーの値またはエンドポイントが誤っている、または再生成済みの古いキー | キーとエンドポイントを確認する |
| `DefaultAzureCredential failed to retrieve a token` | ローカルでサインインしていない、または別のテナントにサインインしている | `az login --tenant <テナント ID>` |
| ローカルでは動くが、デプロイ後に失敗する | マネージド ID が有効でない、またはロールを開発者アカウントにだけ割り当てた | ホストでマネージド ID を有効にし、その ID にロールを割り当てる |
| ユーザー割り当て ID で失敗する | ホストに複数の ID があり、どれを使うか指定していない | `client_id` を指定するか、`AZURE_CLIENT_ID` を設定する |
| 404 Not Found | `model` にモデル名を指定している | デプロイ名を指定する |
| 401 Principal does not have access to API/Operation（Foundry） | 呼び出すモデルや API に対してロールが足りない、または Owner / Contributor などの管理用ロールしか割り当てていない（Owner でも推論はできません） | Learn の案内に沿って「Cognitive Services User」などの推論ロールを割り当て、数分待って再試行 |
| 無効化・再生成したのに旧キーで 200 が返る | ゲートウェイのキャッシュの反映待ち | 時間をおいて再確認。漏えい対応ならキーも再生成する |

（出典：[Microsoft Learn: Entra ID 認証の構成 ― トラブルシューティング](https://learn.microsoft.com/en-us/azure/foundry-classic/openai/how-to/managed-identity)、[ローカル認証の無効化](https://learn.microsoft.com/en-us/azure/ai-services/disable-local-auth)、および筆者の検証結果。エラー コードは状況によって異なる場合があるため、ステータスだけでなく本文のエラー コードとメッセージで判断してください）

---

## 10. 移行チェックリスト

- [ ] キーを使っているアプリ・スクリプト・CI/CD をすべて洗い出した
- [ ] リソース固有のエンドポイント（カスタム サブドメイン）を使い、リージョン共通のエンドポイントを使っていない
- [ ] 各アプリのマネージド ID に必要最小限の推論ロールを割り当て、実際に使う API で呼び出せることを確認した（Azure OpenAI のモデルだけなら「Cognitive Services OpenAI User」、Foundry で OpenAI 以外のモデルも使うなら Learn の案内に沿って「Cognitive Services User」。Owner や Contributor などの管理用ロールで代用していない）
- [ ] 開発者は個人アカウント（`az login`）で接続し、キーを共有していない
- [ ] コードを Entra ID 認証に書き換え、本番で動作確認した（本番では `ManagedIdentityCredential` など特定の資格情報を使っている）
- [ ] RAG で AI Search を使う場合は、アプリの ID に Search Index Data Reader などのデータ用ロールを割り当て、AI Search のキー認証の扱いも決めた
- [ ] `disableLocalAuth=true` を設定し、**キー 1・キー 2 がローカル認証無効を示すエラーで拒否され、Entra ID では呼び出せることを確認した**（本記事の Foundry Tools の検証では 403 `AuthenticationTypeDisabled`。AI Search など、サービスによって応答は異なります）
- [ ] Key Vault やアプリ設定に残っている旧キーを削除し、キーを再生成した
- [ ] Azure Policy を Audit で割り当て、移行後に Deny に切り替えた
- [ ] 修復ポリシーを使う場合は、`publicNetworkAccess` などのパラメーターを明示し、修復前後でネットワーク設定とタグを確認した
- [ ] IaC テンプレート（Bicep / Terraform）で `disableLocalAuth: true` を既定にした
- [ ] すぐに移行できないリソースについて、キーを定期的にローテーションする運用と、移行の期限を決めた
- [ ] 利用量・費用の異常を検知するアラート（予算アラート、メトリック アラート）を設定した

---

## まとめ

- 漏えいした認証情報による AI サービスの不正利用は、実際に高額な被害につながっています。
- **API キーを「守る」より、キーを「使えなくする」**ほうが確実です。
- 移行は「洗い出し → ロール付与 → コード修正 → 無効化と拒否の確認 → Policy で強制」の順で進めます。
- 無効化の確認は、HTTP ステータスだけでなくエラー コード（`AuthenticationTypeDisabled`）まで見て判断します。
- `disableLocalAuth` の反映・切り戻しには時間がかかることがあります。漏えい対応ではキーの再生成も必ず行い、古いキーが拒否されたことを確認してください。
- 修復ポリシーは、ネットワーク設定やタグへの影響を確認してから使います。
- すぐに移行できない場合は、キーを定期的にローテーションし、移行の計画を立ててください。

次回は、RAG 構成での情報漏えいを防ぐ「Azure AI Search のドキュメント単位のアクセス制御」を取り上げる予定です。

---

## 参考資料

- Microsoft Learn: [Disable local authentication in Foundry Tools](https://learn.microsoft.com/en-us/azure/ai-services/disable-local-auth)
- Microsoft Learn: [Custom subdomain names for Foundry Tools](https://learn.microsoft.com/en-us/azure/ai-services/cognitive-services-custom-subdomains)
- Microsoft Learn: [Enable or disable role-based access control in Azure AI Search](https://learn.microsoft.com/en-us/azure/search/search-security-enable-roles)
- Microsoft Learn: [How to configure Azure OpenAI in Microsoft Foundry Models with Microsoft Entra ID authentication (classic)](https://learn.microsoft.com/en-us/azure/foundry-classic/openai/how-to/managed-identity)
- Microsoft Learn: [Configure keyless authentication with Microsoft Entra ID (Microsoft Foundry)](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/how-to/configure-entra-id)
- Microsoft Learn: [Rotate keys in Foundry Tools](https://learn.microsoft.com/en-us/azure/ai-services/rotate-keys)
- Microsoft Learn: [Built-in policy definitions for Azure AI services](https://learn.microsoft.com/en-us/azure/ai-services/policy-reference)
- Azure Policy (GitHub): [DisableLocalAuth_Audit.json](https://github.com/Azure/azure-policy/blob/master/built-in-policies/policyDefinitions/Azure%20Ai%20Services/DisableLocalAuth_Audit.json)
- Azure Policy (GitHub): [DisableLocalAuth_CognitiveServices_DINE.json](https://github.com/Azure/azure-policy/blob/master/built-in-policies/policyDefinitions/Azure%20Ai%20Services/DisableLocalAuth_CognitiveServices_DINE.json)
- JPCERT/CC Eyes: [攻撃者によるAIリソースの悪用](https://blogs.jpcert.or.jp/ja/2026/12/ai_resource_hijacking.html)（2026-12-10）

本記事の内容は公開日時点の情報です。最新の情報は Microsoft Learn をご確認ください。
