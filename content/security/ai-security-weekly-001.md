---
title: Azure AI セキュリティ情報 第 1 号（2026 年 12 月 7 日～13 日）
date: 2026-12-16 09:00:00
series: ai-security
lang: ja
translation_key: ai-security-weekly-001
kind: weekly
issue: 1
period: [2026-12-07, 2026-12-13]
summary: AI サービスの認証情報が狙われている／ASP.NET・IIS の緊急の脆弱性 ほか
expires: 90
tags:
  - Security
  - Azure OpenAI
  - Microsoft Foundry
  - Azure AI セキュリティ情報
---

こんにちは、Azure AI サポートチームの望月です。

今号から、Azure OpenAI・Microsoft Foundry・Azure AI Search・Azure Machine Learning などをお使いの皆さま向けに、**その週のセキュリティ動向と「今週やっておきたいこと」**を週次を基本にお届けします。取り上げる情報がない週は休刊し、重要な情報がある場合は臨時号でお知らせします。

今週は、**AI を使った攻撃の高速化**と、**AI サービスの認証情報を狙う動き**を示す公開情報が相次ぎました。

<!-- more -->

---

## 今週のまとめ

- 漏えいした認証情報で AI サービスを不正に使われ、高額な利用料金を請求される被害が増えていると、JPCERT/CC が注意を呼びかけました。**API キーをやめてマネージド ID へ**、が今週いちばんのおすすめです。
- ASP.NET（.NET Framework）と IIS に緊急の脆弱性が公開され、Microsoft は AI を使った攻撃フレームワークによる悪用を確認しています。**AI アプリの前段で IIS／.NET Framework を使っている場合は、更新と再起動を最優先に**してください。

---

## トピック 1：AI サービスの認証情報が狙われている（JPCERT/CC）

### 何があったか

JPCERT/CC は 12 月 10 日、ブログ記事「攻撃者によるAIリソースの悪用」を公開しました。ポイントは次のとおりです。

- クラウドのアクセスキーなどの認証情報が漏れ、**LLM サービスを大量に使われて数百万円の利用料金が請求される事例**の報告が増えている。
- 攻撃に使われたサーバーには、**複数のクラウド事業者・LLM 事業者に接続するための設定**が残っていた。攻撃者は特定のサービスにこだわらず、使えるものを使おうとしている可能性がある。
- インターネット上の検索サービスを使い、**外部から接続できる AI サーバー（Ollama、Open WebUI、ComfyUI など）を探している**動きも確認された。
- 対策として、有効期間の長いアクセスキーを減らしてマネージド ID などを使うこと、権限を最小限にすること、利用状況と費用の異常を監視することなどが挙げられている。

### Azure AI をお使いの方への影響

Azure OpenAI や Foundry の **API キー**は、漏れると持っている人なら誰でも使えてしまいます。また、Azure の仮想マシンや Azure Machine Learning のコンピューティング上で、オープンソースの推論サーバーや Web UI を**認証なしでインターネットに公開していないか**も確認が必要です。

### 今週やっておきたいこと

- [ ] Azure OpenAI／Foundry リソースの API キー（ローカル認証）を使っているアプリを洗い出し、マネージド ID への移行を計画する
- [ ] 移行が済んだリソースは `disableLocalAuth=true` でキー認証を無効にし、Azure Policy で新しいリソースにも適用する
- [ ] キー認証の無効化は反映までに時間がかかることがあるため、キー 1・キー 2 の両方がローカル認証無効を示すエラーで拒否され、Entra ID での呼び出しは成功することを確認する（本ブログの Foundry Tools の検証では 403 `AuthenticationTypeDisabled`。ステータスだけでなくエラー コードと本文も確認してください）
- [ ] 移行が終わるまでキーを使い続けるリソースは、キーを定期的にローテーションする（キーは 2 つあるので、切り替えながら止めずに更新できます）
- [ ] サブスクリプションに予算アラートを設定し、Azure OpenAI のトークン使用量などのメトリックにもアラートを設定する
- [ ] VM や Azure Machine Learning 上の推論サーバー・Web UI が、意図せずパブリックに公開されていないか（NSG、パブリック IP、エンドポイントの認証）を確認する

📖 詳しい手順は、本ブログの記事「[Azure OpenAI / Foundry の『キー認証をやめる』実践ガイド](https://jpaiblog.github.io/blog/2026/12/16/azure-ai-keyless-auth-guide/)」をご覧ください。

（出典：[JPCERT/CC Eyes「攻撃者によるAIリソースの悪用」](https://blogs.jpcert.or.jp/ja/2026/12/ai_resource_hijacking.html)、2026-12-10／[Microsoft Learn「Azure AI サービスのキーをローテーションする」](https://learn.microsoft.com/azure/ai-services/rotate-keys)）

---

## トピック 2：AI が脆弱性の発見と悪用を加速 ― ASP.NET／IIS の緊急の脆弱性

### 何があったか

- Microsoft は 12 月 8 日（米国時間）の月例セキュリティ更新で、ASP.NET（.NET Framework）のリモートでコードが実行される脆弱性 **CVE-2026-142748**（通称 NemesIIS）を修正しました。認証なしで、細工された HTTP リクエストによってコードを実行される可能性があります。
- 12 月 10 日（米国時間）には、IIS の別の脆弱性 **CVE-2026-105519** を修正する定例外の更新も公開されました。
- Microsoft Security Blog（12 月 11 日）によると、Microsoft は CVE-2026-142748 の悪用を確認しており、**攻撃の多くで、脆弱性のスキャンから悪用・侵入後の活動までを自動化する「エージェント型の攻撃フレームワーク」が使われていた**としています。
- IPA も 12 月 9 日に、12 月の Microsoft 製品の脆弱性について緊急の注意喚起を出しています。

### Azure AI をお使いの方への影響

AI チャットや RAG アプリの Web フロントエンド・API を、**IIS や ASP.NET（.NET Framework）上で動かしている場合**は直接の対象になり得ます。AI を使った攻撃では、更新が公開されてから悪用が始まるまでの時間が非常に短くなっています。

Microsoft Security Blog によると、**.NET Framework 3.5 または 4.x 上の ASP.NET を IIS で動かしているサーバー**は影響を受ける可能性があります。サポート対象のバージョンと適用する更新プログラムは、MSRC の CVE-2026-142748 のページで確認してください。

なお、MSRC の FAQ では **.NET 5 以降と .NET Core は CVE-2026-142748 の対象外**とされています。ただし、IIS の CVE-2026-105519 は別の脆弱性です。IIS を使っている場合は、そちらの対象製品と更新プログラムも確認してください。

### 今週やっておきたいこと

- [ ] IIS／ASP.NET（.NET Framework）を使っているサーバーに、12 月 8 日の .NET Framework 更新と 12 月 10 日の定例外更新を適用し、**サーバーを再起動する**（IIS の再起動やアプリケーション プールのリサイクルだけでは不十分です）
- [ ] すぐに更新できない場合は、Azure Web Application Firewall（Front Door／Application Gateway）のカスタム ルールで一時的に防御する（あくまで更新までのつなぎです）
- [ ] インターネットに公開していて更新が遅れたサーバーは、Microsoft のガイダンスに沿って侵害の痕跡（Web シェルなど）を調査する
- [ ] 侵害が疑われるサーバーでは、ASP.NET のマシン キーを置き換える（更新を適用しただけでは、盗まれたキーを使ったアクセスは防げません）

（出典：[MSRC「CVE-2026-142748 | .NET Framework Remote Code Execution Vulnerability」](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-142748)、2026-12-08／[Microsoft Security Blog「Critical ASP.NET and IIS vulnerabilities: Exploitation, mitigation, and Microsoft guidance」](https://www.microsoft.com/en-us/security/blog/2026/12/11/critical-asp-net-iis-vulnerabilities-exploitation-mitigation-microsoft-defender-guidance/)、2026-12-11／[Microsoft Tech Community「Addressing NemesIIS (CVE-2026-142748): upgrade guidance and Azure WAF mitigations」](https://techcommunity.microsoft.com/blog/azurenetworksecurityblog/addressing-nemesiis-cve-2026-142748-upgrade-guidance-and-azure-waf-mitigations/4580359)、2026-12-08／[IPA「Microsoft 製品の脆弱性対策について(2026年12月)」](https://www.ipa.go.jp/security/security-alert/2026/1209-ms.html)、2026-12-09）

---

## トピック 3：Microsoft が「AI safety can't wait」を公開

Microsoft の副会長 兼 プレジデントであるブラッド・スミス氏は 12 月 8 日、公式ブログ「AI safety can't wait」と白書を公開し、AI の安全性について 5 つの取り組みを提案しました。その中には、AI の悪用を防ぐために技術業界全体で取り組むこと（クラウド事業者が AI モデルを利用する顧客を把握することを含む）や、AI に関するインシデントへの対応能力を高めることが含まれています。

AI の安全性は、モデルを開発する事業者だけでなく、**クラウド事業者や AI を利用する企業も一緒に担っていく**という方向性です。利用者側の私たちにとっては、トピック 1・2 のような「自分たちの AI 環境を悪用させない」取り組みが、その一部になります。

（出典：[The Official Microsoft Blog「AI safety can't wait—We need bold action now to protect the public」](https://blogs.microsoft.com/blog/2026/12/08/ai-safety-cant-wait/)、2026-12-08）

---

## 今週のチェックリスト（まとめ）

| 優先度 | やること | 対象 |
|---|---|---|
| 🔴 最優先 | IIS／ASP.NET（.NET Framework）サーバーに 12 月の更新を適用して再起動 | AI アプリのフロントエンドを IIS で動かしている方 |
| 🟠 今週中 | API キーを使っているアプリの洗い出しと、マネージド ID への移行計画 | Azure OpenAI／Foundry をお使いのすべての方 |
| 🟠 今週中 | 予算アラートと利用量のメトリック アラートを設定 | すべての方 |
| 🟡 余裕があれば | VM／Azure Machine Learning 上の推論サーバーや Web UI の公開範囲を点検 | 自前でモデルを動かしている方 |

---

## 次号の予告

来週は、引き続き最新の動向に加えて、AI エージェントやツール呼び出しを使うアプリで注意したい「間接プロンプト インジェクション」の基本をご紹介する予定です。

本記事の内容は公開日時点の情報です。各脆弱性の最新の状況は、MSRC のセキュリティ更新プログラム ガイドでご確認ください。

---

## 参考資料

- JPCERT/CC Eyes: [攻撃者によるAIリソースの悪用](https://blogs.jpcert.or.jp/ja/2026/12/ai_resource_hijacking.html)（2026-12-10）
- Microsoft Security Blog: [Critical ASP.NET and IIS vulnerabilities: Exploitation, mitigation, and Microsoft guidance](https://www.microsoft.com/en-us/security/blog/2026/12/11/critical-asp-net-iis-vulnerabilities-exploitation-mitigation-microsoft-defender-guidance/)（2026-12-11）
- Microsoft Tech Community: [Addressing NemesIIS (CVE-2026-142748): upgrade guidance and Azure WAF mitigations](https://techcommunity.microsoft.com/blog/azurenetworksecurityblog/addressing-nemesiis-cve-2026-142748-upgrade-guidance-and-azure-waf-mitigations/4580359)（2026-12-08）
- IPA: [Microsoft 製品の脆弱性対策について(2026年12月)](https://www.ipa.go.jp/security/security-alert/2026/1209-ms.html)（2026-12-09）
- MSRC: [CVE-2026-142748 | .NET Framework Remote Code Execution Vulnerability](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-142748)（2026-12-08）
- MSRC: [CVE-2026-105519 | Microsoft Internet Information Services Remote Code Execution Vulnerability](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-105519)（2026-12-10 米国時間）
- Microsoft Learn: [Azure AI サービスのキーをローテーションする](https://learn.microsoft.com/azure/ai-services/rotate-keys)
- The Official Microsoft Blog: [AI safety can't wait—We need bold action now to protect the public](https://blogs.microsoft.com/blog/2026/12/08/ai-safety-cant-wait/)（2026-12-08）
