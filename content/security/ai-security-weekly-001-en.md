---
title: "Azure AI Security Updates — Issue 1 (December 7–13, 2026)"
date: 2026-12-16 09:00:00
series: ai-security
lang: en
translation_key: ai-security-weekly-001
permalink: en/2026/12/16/ai-security-weekly-001/
kind: weekly
issue: 1
period: [2026-12-07, 2026-12-13]
summary: Stolen credentials put AI services at risk / Critical ASP.NET and IIS vulnerabilities, and more
expires: 90
tags:
  - Security
  - Azure OpenAI
  - Microsoft Foundry
---

Hello, this is Mochizuki from the Azure AI Support Team.

Starting with this issue, we will bring users of Azure OpenAI, Microsoft Foundry, Azure AI Search, Azure Machine Learning, and related services **a weekly overview of security developments and actions to take this week**. We may skip a week when there is nothing to cover, and publish special issues when important information becomes available.

This week brought a series of public reports on **AI accelerating attacks** and **attackers targeting credentials for AI services**.

<!-- more -->

---

## This week's summary

- JPCERT/CC warned of a growing number of reports of AI services being abused through leaked credentials, leaving victims with large usage bills. **Move from API keys to managed identities** is our top recommendation this week.
- Critical vulnerabilities were disclosed in ASP.NET on .NET Framework and in IIS. Microsoft has confirmed exploitation involving AI-powered attack frameworks. **If your AI application's frontend uses IIS or .NET Framework, prioritize installing updates and restarting the server.**

---

## Topic 1: Credentials for AI services are being targeted (JPCERT/CC)

### What happened

On December 10, JPCERT/CC published an article titled "Abuse of AI resources by attackers" (in Japanese). Key points include:

- Reports are increasing of leaked credentials, such as cloud access keys, being used to **consume large amounts of LLM services and generate bills of several million yen**.
- Investigated attack servers contained settings for **multiple cloud and LLM providers**. Attackers may be trying to use whatever is available rather than relying on one service.
- Attackers used internet search services to **look for externally accessible AI servers, including Ollama, Open WebUI, and ComfyUI**.
- Recommended measures include reducing long-lived access keys in favor of managed identities where possible, minimizing permissions, and monitoring usage and cost anomalies.

### What this means for Azure AI users

If an **API key** for Azure OpenAI or Foundry leaks, anyone who possesses it may be able to use it. Also check that open-source inference servers or web UIs running on Azure virtual machines or Azure Machine Learning compute are **not exposed to the internet without authentication**.

### Actions to take this week

- [ ] Identify applications using API keys (local authentication) for Azure OpenAI or Foundry resources and plan their migration to managed identities.
- [ ] For resources whose callers have migrated, set `disableLocalAuth=true` to disable key authentication and use Azure Policy to apply the policy to new resources.
- [ ] Allow time for the change to propagate. Confirm that both key 1 and key 2 are rejected with an error indicating local authentication is disabled, while Microsoft Entra ID requests succeed. Our Foundry Tools tests returned 403 `AuthenticationTypeDisabled`; check the error code and body, not just the HTTP status.
- [ ] Rotate keys regularly on resources that must continue using key authentication during migration. The two-key design allows you to switch keys without interrupting service.
- [ ] Configure subscription budget alerts and metric alerts, such as Azure OpenAI token usage alerts.
- [ ] Check whether inference servers or web UIs on VMs or Azure Machine Learning compute are unintentionally exposed publicly, including NSGs, public IP addresses, and endpoint authentication.

For detailed steps, see our [practical guide to moving away from API keys in Azure OpenAI / Foundry](https://jpaiblog.github.io/blog/en/2026/12/16/azure-ai-keyless-auth-guide/).

Sources: [JPCERT/CC Eyes: Abuse of AI resources by attackers (Japanese)](https://blogs.jpcert.or.jp/ja/2026/12/ai_resource_hijacking.html), December 10, 2026; [Microsoft Learn: Rotate keys in Foundry Tools](https://learn.microsoft.com/azure/ai-services/rotate-keys).

---

## Topic 2: AI accelerates vulnerability discovery and exploitation — critical ASP.NET and IIS vulnerabilities

### What happened

- Microsoft's December 8 monthly security updates (US time) fixed **CVE-2026-142748**, also known as NemesIIS, a remote code execution vulnerability affecting ASP.NET on .NET Framework. A specially crafted HTTP request may allow an unauthenticated attacker to execute code.
- On December 10 (US time), Microsoft released an out-of-band update for a separate IIS vulnerability, **CVE-2026-105519**.
- According to the December 11 Microsoft Security Blog post, Microsoft confirmed exploitation of CVE-2026-142748. **Many attacks used agentic offensive frameworks that automate vulnerability scanning, exploitation, and post-breach activity.**
- On December 9, IPA also issued an urgent advisory about the December Microsoft product vulnerabilities.

### What this means for Azure AI users

If the web frontend or API for your AI chat or RAG application runs on **IIS or ASP.NET on .NET Framework**, it may be directly affected. AI-powered attacks can greatly shorten the time between a patch becoming available and exploitation.

Microsoft Security Blog states that servers running **ASP.NET on .NET Framework 3.5 or 4.x with IIS** may be affected. Check the MSRC page for CVE-2026-142748 for supported versions and applicable updates.

The MSRC FAQ states that **.NET 5 and later and .NET Core are not affected by CVE-2026-142748**. However, IIS vulnerability CVE-2026-105519 is separate. If you use IIS, check its affected products and applicable updates as well.

### Actions to take this week

- [ ] Install the December 8 .NET Framework update and the December 10 out-of-band update on affected IIS / ASP.NET servers, then **restart the server**. Restarting IIS or recycling application pools is not sufficient.
- [ ] If you cannot patch immediately, use Azure Web Application Firewall custom rules on Front Door or Application Gateway as temporary protection. These are a bridge to patching, not a replacement.
- [ ] Investigate internet-facing servers that remained unpatched for signs of compromise, such as web shells, following Microsoft's guidance.
- [ ] If compromise is suspected, replace ASP.NET machine keys. Patching alone does not prevent access using stolen keys.

Sources: [MSRC: CVE-2026-142748](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-142748), December 8, 2026; [Microsoft Security Blog: Critical ASP.NET and IIS vulnerabilities](https://www.microsoft.com/en-us/security/blog/2026/12/11/critical-asp-net-iis-vulnerabilities-exploitation-mitigation-microsoft-defender-guidance/), December 11; [Microsoft Tech Community: Addressing NemesIIS](https://techcommunity.microsoft.com/blog/azurenetworksecurityblog/addressing-nemesiis-cve-2026-142748-upgrade-guidance-and-azure-waf-mitigations/4580359), December 8; [IPA advisory (Japanese)](https://www.ipa.go.jp/security/security-alert/2026/1209-ms.html), December 9.

---

## Topic 3: Microsoft publishes "AI safety can't wait"

On December 8, Microsoft Vice Chair and President Brad Smith published the official blog post "AI safety can't wait" and an accompanying white paper proposing five steps for AI safety. These include mobilizing the broader technology ecosystem to prevent AI misuse, including requiring cloud providers to know customers accessing AI models, and building effective response capabilities for AI incidents.

The direction is that **cloud providers and organizations using AI share responsibility**, alongside companies developing models. For users, protecting our own AI environments against misuse, as discussed in Topics 1 and 2, is part of that effort.

Source: [The Official Microsoft Blog: AI safety can't wait—We need bold action now to protect the public](https://blogs.microsoft.com/blog/2026/12/08/ai-safety-cant-wait/), December 8, 2026.

---

## This week's checklist

| Priority | Action | Who should act |
|---|---|---|
| Highest | Install December updates on IIS / ASP.NET (.NET Framework) servers and restart them | Users hosting AI application frontends on IIS |
| This week | Inventory applications using API keys and plan migration to managed identities | All Azure OpenAI / Foundry users |
| This week | Configure budget and usage metric alerts | Everyone |
| When possible | Review exposure of inference servers and web UIs on VMs / Azure Machine Learning | Users hosting their own models |

---

## Coming next

Next week, alongside the latest developments, we plan to introduce the basics of indirect prompt injection and what to watch for in applications that use AI agents or tool calls.

This article reflects information available at publication. Check the MSRC Security Update Guide for the latest status of each vulnerability.

---

## References

- JPCERT/CC Eyes: [Abuse of AI resources by attackers (Japanese)](https://blogs.jpcert.or.jp/ja/2026/12/ai_resource_hijacking.html) (December 10, 2026)
- Microsoft Security Blog: [Critical ASP.NET and IIS vulnerabilities: Exploitation, mitigation, and Microsoft guidance](https://www.microsoft.com/en-us/security/blog/2026/12/11/critical-asp-net-iis-vulnerabilities-exploitation-mitigation-microsoft-defender-guidance/) (December 11, 2026)
- Microsoft Tech Community: [Addressing NemesIIS (CVE-2026-142748): upgrade guidance and Azure WAF mitigations](https://techcommunity.microsoft.com/blog/azurenetworksecurityblog/addressing-nemesiis-cve-2026-142748-upgrade-guidance-and-azure-waf-mitigations/4580359) (December 8, 2026)
- IPA: [Microsoft product vulnerability advisory, December 2026 (Japanese)](https://www.ipa.go.jp/security/security-alert/2026/1209-ms.html) (December 9, 2026)
- MSRC: [CVE-2026-142748 | .NET Framework Remote Code Execution Vulnerability](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-142748) (December 8, 2026)
- MSRC: [CVE-2026-105519 | Microsoft Internet Information Services Remote Code Execution Vulnerability](https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-105519) (December 10, 2026, US time)
- Microsoft Learn: [Rotate keys in Foundry Tools](https://learn.microsoft.com/azure/ai-services/rotate-keys)
- The Official Microsoft Blog: [AI safety can't wait—We need bold action now to protect the public](https://blogs.microsoft.com/blog/2026/12/08/ai-safety-cant-wait/) (December 8, 2026)
