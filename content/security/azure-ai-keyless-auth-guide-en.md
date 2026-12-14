---
title: "Moving away from API keys in Azure OpenAI / Foundry — a practical guide to disableLocalAuth and managed identities"
date: 2026-12-16 09:00:00
series: ai-security
lang: en
translation_key: azure-ai-keyless-auth-guide
permalink: en/2026/12/16/azure-ai-keyless-auth-guide/
kind: guide
reviewed: 2026-12-13
summary: How to disable local authentication and migrate to Microsoft Entra ID and managed identities
tags:
  - Azure OpenAI
  - Microsoft Foundry
  - Security
  - Microsoft Entra ID
---

Hello, this is Mochizuki from the Azure AI Support Team.

This article explains how to **disable API key authentication (local authentication) and migrate to Microsoft Entra ID and managed identities** for Foundry Tools resources (formerly Azure AI services), including Azure OpenAI models in Microsoft Foundry.

Even if you store your keys in Key Vault, please read on. As long as you continue using keys, the risk of a key leaking remains.

<!-- more -->

---

## 1. Why move away from API keys now?

### Abuse of AI services through leaked credentials is increasing

On December 10, 2026, JPCERT/CC published "[Abuse of AI resources by attackers](https://blogs.jpcert.or.jp/ja/2026/12/ai_resource_hijacking.html)" (Japanese). Its key points include:

- Reports are increasing of leaked credentials being used to consume large amounts of LLM services, **leaving victims with usage bills of several million yen**.
- Attack servers contained configuration for multiple cloud and LLM providers. Attackers may be trying to use whatever is available rather than targeting only one service.
- A leading recommendation is to **reduce long-lived access keys and use temporary credentials or managed identities where possible**.

### Weaknesses of API keys

Azure OpenAI API keys have the following characteristics.

| Aspect | API keys (local authentication) | Entra ID (for example, managed identities) |
|---|---|---|
| Lifetime | Indefinite until regenerated | Short-lived access tokens |
| Permission granularity | Inference access across the resource | Controlled through Azure RBAC roles |
| Identifying the caller | Anyone holding the key is treated alike | Activity can be distinguished and recorded by identity |
| Exposure paths | Source code, configuration files, chats, CI logs, and more | No application secrets to store when using managed identities |
| Conditional Access | Not applicable | Can apply to developer accounts |

Azure creates managed identities and rotates their credentials, so **there is no secret for you to store or rotate** ([Microsoft Learn: Entra ID authentication](https://learn.microsoft.com/en-us/azure/foundry-classic/openai/how-to/managed-identity)).

> Storing keys in Key Vault is good practice. However, if an application retrieves and uses a key, exposure paths still exist through memory, logs, or configuration mistakes. This guide aims not just to store keys safely, but to **make key authentication unusable**.

---

## 2. Migration overview

Disabling keys immediately will stop applications that still use them. We recommend these five steps so that you can check the impact as you proceed.

```text
STEP 1  Inventory       Identify applications and people using keys
STEP 2  Assign roles    Grant access to managed identities and developers
STEP 3  Update code     Replace keys with token acquisition and deploy
STEP 4  Disable keys    Set disableLocalAuth=true and verify rejection
STEP 5  Prevent drift   Enforce the setting for new resources with Azure Policy
```

---

## 3. STEP 1: Inventory current usage

Identify where keys are being used.

- **Review code and configuration**: Search repositories, App Service / Functions application settings, and Key Vault secrets for strings such as `api-key`, `AZURE_OPENAI_API_KEY`, and `AzureKeyCredential`.
- **Identify who retrieves keys**: Use the activity log to see who performs `Microsoft.CognitiveServices/accounts/listKeys/action`. The operation appears as "List Keys" in English. Casing can vary, for example `listKeys` or `listkeys`, so take care when filtering.
- **Check the current setting**: Retrieve the resource with PowerShell `Get-AzCognitiveServicesAccount` and inspect `DisableLocalAuth`. A value of `true` means local authentication is disabled ([Microsoft Learn: Disable local authentication](https://learn.microsoft.com/en-us/azure/ai-services/disable-local-auth)).

> **Prerequisite**: Entra ID authentication requires a **custom subdomain**, a resource-specific endpoint. Tokens cannot be used with regional endpoints such as `https://<region>.api.cognitive.microsoft.com`. Use the endpoint shown by the service, for example under "Keys and Endpoint" in the Azure portal, in a format such as `https://<resource-name>.openai.azure.com` or `https://<resource-name>.cognitiveservices.azure.com`.
>
> In the author's Language resource tests, sending a token to the regional endpoint returned **400 BadRequest** with "Please provide a custom subdomain for token authentication, otherwise API key is required." The same token returned 200 at the resource-specific endpoint. Do not expect every failure to be 401; inspect the response body. A resource-specific endpoint may also have been provisioned automatically even when a subdomain was not specified at creation. Check the endpoint supplied by the service, not just the template settings.

---

## 4. STEP 2: Assign roles

Assign an appropriate role on the Azure OpenAI resource to the identity that calls the inference API.

| Caller | Identity | Example role |
|---|---|---|
| Azure-hosted applications: App Service, Functions, Container Apps, VMs, etc. | Managed identity | Cognitive Services OpenAI User; for non-OpenAI Foundry models, Cognitive Services User |
| Local development | Developer's own account (`az login`) | Cognitive Services OpenAI User; for non-OpenAI Foundry models, Cognitive Services User |
| Hosts outside Azure, CI/CD | Service principal, preferably with workload identity federation | Least-privilege role required by the workload |

> **Check roles carefully for Foundry resources**: Microsoft Learn instructs callers of non-OpenAI models such as DeepSeek to use **Cognitive Services User** for Entra ID authentication. Requirements may vary by endpoint and API. **Test the actual API you intend to use with the assigned role.**
>
> Management roles such as **Owner** or **Contributor** alone do not grant Entra ID inference access. In the author's tests, managed identities with only Owner or only Contributor received 401 for inference, even though management operations, such as reading resource information, succeeded with Owner. Management and data-plane permissions are different. Also note that Contributor is not the same role as **Cognitive Services OpenAI Contributor**; check the full name.

Choose the identity type as follows:

- **System-assigned managed identity**: When a single hosting resource needs access.
- **User-assigned managed identity**: When several resources need the same access, or when you want to grant roles before creating the host.

Example role assignment with Azure CLI:

```bash
# Assign a role to the application's managed identity (principal ID).
az role assignment create \
  --assignee <MANAGED-IDENTITY-PRINCIPAL-ID> \
  --role "Cognitive Services OpenAI User" \
  --scope /subscriptions/<SUBSCRIPTION-ID>/resourceGroups/<RESOURCE-GROUP>/providers/Microsoft.CognitiveServices/accounts/<RESOURCE-NAME>
```

> Role assignments take time to propagate. Microsoft Learn gives approximately five minutes as a guideline. If you receive 401 or 403 immediately after assignment, wait and retry.
>
> Inference roles can also include management-plane **read** permissions. For example, Cognitive Services OpenAI User includes `Microsoft.CognitiveServices/*/read`, allowing deployment listings. **Changes**, such as creating, updating, or deleting deployments, require another role, such as Cognitive Services Contributor. Cognitive Services User also includes management actions such as listing keys. Understand its scope rather than assigning it automatically just because you use non-OpenAI models.

---

## 5. STEP 3: Update application code

The key change is to **acquire and send an Entra ID access token instead of a key**. The Azure Identity library's `DefaultAzureCredential` can use your `az login` session locally and a managed identity in Azure, allowing **the same code to run in both environments**.

### Python (OpenAI library and v1 endpoint)

```bash
pip install openai azure-identity
```

**Before: key authentication**

```python
from openai import OpenAI
import os

client = OpenAI(
    base_url="https://YOUR-RESOURCE-NAME.openai.azure.com/openai/v1/",
    api_key=os.environ["AZURE_OPENAI_API_KEY"],   # Uses a key.
)
```

**After: Entra ID authentication**

```python
from openai import OpenAI
from azure.identity import DefaultAzureCredential, get_bearer_token_provider

token_provider = get_bearer_token_provider(
    DefaultAzureCredential(),
    "https://ai.azure.com/.default",
)

client = OpenAI(
    base_url="https://YOUR-RESOURCE-NAME.openai.azure.com/openai/v1/",
    api_key=token_provider,   # A callable that returns a token, not a key.
)

response = client.chat.completions.create(
    model="YOUR-DEPLOYMENT-NAME",   # Deployment name, not model name.
    messages=[{"role": "user", "content": "Hello"}],
)
print(response.choices[0].message.content)
```

> **Why pass a token provider to `api_key`?** The name can be confusing in a keyless example. This parameter accepts a callable as well as a string. With a callable, the client invokes it for each request to obtain a current access token and sends it as a bearer token in the `Authorization` header. No API key is created, stored, or transmitted. `get_bearer_token_provider` handles token caching and refresh automatically.

> Earlier examples used the scope `https://cognitiveservices.azure.com/.default`. In the author's v1 chat completion tests, both scopes produced the same results. For new code, we recommend `https://ai.azure.com/.default` to match the current Microsoft Learn examples.

**For a user-assigned managed identity**, specify which identity to use:

```python
from azure.identity import ManagedIdentityCredential, get_bearer_token_provider

token_provider = get_bearer_token_provider(
    ManagedIdentityCredential(client_id="YOUR-USER-ASSIGNED-CLIENT-ID"),
    "https://ai.azure.com/.default",
)
```

To keep using `DefaultAzureCredential`, as in local development, set `AZURE_CLIENT_ID` on the Azure host.

> **Pin the credential type in production.** `DefaultAzureCredential` tries several credentials in sequence and uses the first that succeeds. This is convenient during development, but the selected credential can change with the environment. During the author's testing, changing the Azure CLI's default sign-in tenant caused `DefaultAzureCredential` to obtain a token from another tenant, leading to HTTP 400 because the token and resource tenants did not match. Microsoft Learn recommends a specific credential such as `ManagedIdentityCredential`, or a `ChainedTokenCredential` containing only approved credential types, for production.
>
> ```python
> # Production example: use only managed identity.
> from azure.identity import ManagedIdentityCredential, get_bearer_token_provider
>
> token_provider = get_bearer_token_provider(
>     ManagedIdentityCredential(),   # Specify client_id for a user-assigned identity.
>     "https://ai.azure.com/.default",
> )
> ```

### C# (Azure.AI.OpenAI)

```csharp
using Azure.AI.OpenAI;
using Azure.Identity;

// Before: new AzureOpenAIClient(new Uri(endpoint), new AzureKeyCredential(key));
var client = new AzureOpenAIClient(
    new Uri("https://YOUR-RESOURCE-NAME.openai.azure.com/"),
    new DefaultAzureCredential());

var chat = client.GetChatClient("YOUR-DEPLOYMENT-NAME");
var result = await chat.CompleteChatAsync("Hello");
Console.WriteLine(result.Value.Content[0].Text);
```

### JavaScript / TypeScript (openai and @azure/identity)

```typescript
import { AzureOpenAI } from "openai";
import { DefaultAzureCredential, getBearerTokenProvider } from "@azure/identity";

const azureADTokenProvider = getBearerTokenProvider(
  new DefaultAzureCredential(),
  "https://ai.azure.com/.default"
);

// Before: new AzureOpenAI({ apiKey: process.env.AZURE_OPENAI_API_KEY, ... })
const client = new AzureOpenAI({
  endpoint: "https://YOUR-RESOURCE-NAME.openai.azure.com/",
  azureADTokenProvider,
  apiVersion: "2024-10-21",
  deployment: "YOUR-DEPLOYMENT-NAME",
});

const result = await client.chat.completions.create({
  model: "YOUR-DEPLOYMENT-NAME",
  messages: [{ role: "user", content: "Hello" }],
});
console.log(result.choices[0].message.content);
```

> On December 12–13, 2026, the author verified calls using Python (`openai` 3.19.0 / `azure-identity` 1.25.3), C# (`Azure.AI.OpenAI` 2.1.0 / `Azure.Identity` 1.17.1, .NET 8), and JavaScript (`openai` 7.71.0 / `@azure/identity` 4.14.1, API version `2024-10-21`). These are the versions used for testing, not a statement of the latest versions. When using different versions, check SDK release notes and authentication behavior.

### Verify permissions before updating application code

```bash
TOKEN=$(az account get-access-token --resource https://ai.azure.com --query accessToken --output tsv)

curl https://YOUR-RESOURCE-NAME.openai.azure.com/openai/v1/chat/completions \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"model": "YOUR-DEPLOYMENT-NAME", "messages": [{"role": "user", "content": "Hello"}]}'
```

> Do not paste the token into chats, tickets, or screenshots. Even though it expires quickly, it remains a usable credential until then.

---

## 6. STEP 4: Disable keys and verify that requests are rejected

Once all callers have moved to Entra ID authentication, disable local authentication.

### How to disable it

**PowerShell (existing resource)**

```powershell
Connect-AzAccount
Set-AzCognitiveServicesAccount -ResourceGroupName "my-resource-group" -Name "my-resource-name" -DisableLocalAuth $true
```

If `-DisableLocalAuth` is not recognized, update the module with `Update-Module -Name Az.CognitiveServices`.

**Bicep (new or infrastructure-as-code-managed resource)**

```bicep
param resourceName string
param location string = resourceGroup().location

resource aoai 'Microsoft.CognitiveServices/accounts@2024-10-01' = {
  name: resourceName
  location: location
  kind: 'OpenAI'   // Use 'AIServices' for a Foundry resource.
  sku: { name: 'S0' }
  properties: {
    customSubDomainName: resourceName
    disableLocalAuth: true
  }
}
```

This example uses management API version `2024-10-01`, which supports `disableLocalAuth` ([Microsoft Learn: Bicep reference](https://learn.microsoft.com/en-us/azure/templates/microsoft.cognitiveservices/2024-10-01/accounts)). Supply your resource name as `resourceName`. Model deployment and caller role assignments are separate steps.

### Disabling local authentication is not immediate

This is the most important caveat. Microsoft Learn explains that:

- The change takes effect on the **control plane immediately**.
- The shared gateway enforcing authentication may **continue accepting previously valid keys until its cached configuration refreshes**.
- Propagation typically finishes in minutes but **can take several hours**, depending on region, load, and cache state.

In the author's tests, old keys were rejected in just under a minute. That was a limited set of observations in one region. Do not conclude that access has stopped merely because the setting is `true`; verify actual rejection as described below.

In other words, setting `disableLocalAuth=true` after a leak does not immediately make the situation safe. **During incident response, regenerate both key 1 and key 2 as well.**

### Confirm that old keys are rejected specifically because key authentication is disabled

Before considering the change complete, check these three points against **the same endpoint and deployment name**:

1. Before disabling local authentication, verify that the current key can perform inference (200).
2. After disabling it, confirm that **both key 1 and key 2** are rejected.
3. Confirm that Entra ID authentication to the same target still succeeds (200).

Check **the error code and response body as well as the HTTP status**. In the author's tests, previously valid keys were rejected with **403**:

```json
{"error": {"code": "AuthenticationTypeDisabled", "message": "Key based authentication is disabled for this resource."}}
```

By contrast, **401** with "Access denied due to invalid subscription key or wrong API endpoint" can also indicate a mistyped key or an incorrect endpoint. Relying on 401 alone can hide a mistake in your verification request.

```bash
curl -i https://YOUR-RESOURCE-NAME.openai.azure.com/openai/v1/chat/completions \
  -H "api-key: <OLD-KEY>" \
  -H "Content-Type: application/json" \
  -d '{"model": "YOUR-DEPLOYMENT-NAME", "messages": [{"role": "user", "content": "test"}]}'
# 403 with "AuthenticationTypeDisabled" confirms the expected rejection.
# 200 means propagation has not completed.
# For 401, recheck the key and endpoint.
```

> Disabling local authentication also prevents **listing keys**, returning an error such as "disableLocalAuth is set to be true". If you need the old keys for verification, retain them securely before disabling local authentication and discard them afterward. Never paste keys into chats, tickets, or logs.

### Re-enable local authentication if necessary

Use `-DisableLocalAuth $false` to re-enable it if a problem occurs. This change also takes time to propagate. In the author's tests, keys continued to receive 403 for more than ten minutes after the setting was confirmed as `false`. There is no guaranteed upper bound, so **schedule the change on the assumption that rollback also takes time**.

---

## 7. STEP 5: Make keyless authentication the default with Azure Policy

Changing existing resources is not enough if new resources still allow keys. Use built-in policies to enforce the setting at subscription or resource-group scope.

| Built-in policy | Effects | When to use it |
|---|---|---|
| Azure AI Services resources should have key access disabled (disable local authentication) | Audit (default) / Deny / Disabled | Start with **Audit** to identify noncompliant resources; move to **Deny** after migration to prevent new noncompliant resources |
| Configure Azure AI Services resources to disable local key access (disable local authentication) | DeployIfNotExists / Disabled | Automatically remediate existing resources through remediation tasks |

> The first policy covers **Azure AI Search** as well as Cognitive Services accounts, including Azure OpenAI and Foundry resources. If your RAG solution uses AI Search, plan its authentication changes too. AI Search also supports a mode that allows both keys and RBAC.
>
> In the author's AI Search tests, disabling local authentication caused both previously working primary and secondary admin keys to return **401**. A managed identity with **Search Index Data Reader** could still retrieve the same document, while an identity with only Owner received 403. Assign data-plane roles such as **Search Index Data Reader / Contributor** for data access. Status codes differ across services and configurations—403 for the tested Foundry Tools calls versus 401 for AI Search—so inspect the response body too.

> Assigning Deny immediately can break templates or tools that assume key authentication. Follow **Audit → impact assessment → Deny**. The policy description warns that some development tools do not work with keys disabled. Confirm that your portals and tools support Entra ID authentication first. In the author's December 2026 tests, a user with an inference role could use the chat playground for deployed models from a project in the **new Foundry portal** even after disabling key authentication.

> **The DeployIfNotExists remediation policy may affect more than key settings.** Review parameter defaults and the deployed template before assignment.
>
> - The built-in `publicNetworkAccess` parameter **defaults to `Disabled`**. Remediation with defaults may disable public network access. Specify the parameter explicitly if you need to keep a public endpoint.
> - In the author's test environment, remediation **removed existing resource tags**. Tags remained on a comparison resource excluded from remediation and did not reappear on the remediated resource during more than 30 minutes of observation. If tags drive cost management or automation, check them before and after remediation and prepare a restoration procedure.
> - Remediation requires a managed identity with the roles specified by the policy definition. Tasks may take time; the tests took more than ten minutes.

If Microsoft Defender for Cloud is enabled, this also appears as the recommendation "Microsoft Foundry resources should have key access disabled (disable local authentication)".

---

## 8. If you cannot migrate immediately: rotate keys regularly

Some tools do not support Entra ID authentication, so you may not be able to stop using keys immediately. While keys remain in use, **rotate (regenerate) them regularly** to shorten the period in which a leaked key remains usable, and plan your migration.

Each resource has two keys, key 1 and key 2, to allow rotation without downtime. **Regenerating a key invalidates its old value**, so switch applications before regenerating the key they use.

**Procedure when using key 1**

1. If both keys are used in production, update applications to use only key 1.
2. Regenerate key 2: open "Keys and Endpoint" for the resource in the Azure portal and select "Regenerate Key 2".
3. Switch applications to the new key 2. Use logs or other checks to confirm that all callers have switched.
4. Regenerate key 1 using the same approach.

```bash
# Regenerate key 2 with Azure CLI.
az cognitiveservices account keys regenerate \
  --resource-group <RESOURCE-GROUP> --name <RESOURCE-NAME> --key-name key2
```

> If keys are stored in Key Vault, update the corresponding secrets too. Regeneration invalidates the old value regardless of where it is stored.
>
> **Do not assume the old value stops working immediately.** In the author's tests, it returned 200 immediately after regeneration completed, then 401 in subsequent checks 30 seconds to a little over a minute later. Keep the application operational on the other key and confirm both that **the old value is rejected** and that **the new value works**.

---

## 9. Common errors and troubleshooting

| Symptom | Common cause | Action |
|---|---|---|
| 400 / 401 "Please provide a custom subdomain for token authentication" when using a token | A regional endpoint is being used | Use the resource-specific endpoint supplied by the service, such as `https://<resource-name>.openai.azure.com` |
| 401 / 403 `PermissionDenied` when using a token | Missing inference role or propagation delay; the author's tests returned 401 with no role or only Contributor | Check the role assignment on the resource, wait a few minutes, and retry |
| 400 due to a token/resource tenant mismatch | A token from another tenant, possibly selected by `DefaultAzureCredential` | Check the sign-in tenant and pin the credential type in production |
| 403 `AuthenticationTypeDisabled` when using a key | Local authentication is disabled; this is the expected rejection | Switch to Entra ID authentication |
| 401 "Access denied due to invalid subscription key" when using a key | Wrong key or endpoint, or an old regenerated key | Check the key and endpoint |
| `DefaultAzureCredential failed to retrieve a token` | Not signed in locally or signed in to the wrong tenant | Run `az login --tenant <TENANT-ID>` |
| Works locally but fails after deployment | Managed identity is disabled, or the role was assigned only to the developer | Enable the host's managed identity and assign the role to it |
| Failure with a user-assigned identity | Multiple identities exist and none was selected | Specify `client_id` or set `AZURE_CLIENT_ID` |
| 404 Not Found | `model` contains a model name rather than the deployment name | Use the deployment name |
| 401 "Principal does not have access to API/Operation" in Foundry | Insufficient permissions for the model or API, or only a management role such as Owner / Contributor | Assign the documented inference role, such as Cognitive Services User, then allow time for propagation |
| Old key still returns 200 after disabling or regenerating it | Gateway configuration cache has not refreshed | Wait and verify again; regenerate keys too when responding to a leak |

Sources: [Microsoft Learn: Entra ID authentication and troubleshooting](https://learn.microsoft.com/en-us/azure/foundry-classic/openai/how-to/managed-identity), [Disable local authentication](https://learn.microsoft.com/en-us/azure/ai-services/disable-local-auth), and the author's tests. Error codes can vary by circumstances; inspect the code and message in the body, not just the status.

---

## 10. Migration checklist

- [ ] Inventory all applications, scripts, and CI/CD jobs using keys.
- [ ] Use a resource-specific endpoint (custom subdomain), not a regional endpoint.
- [ ] Assign each application's managed identity the least-privilege inference role and verify the actual API. For Azure OpenAI models alone, use Cognitive Services OpenAI User; for non-OpenAI Foundry models, follow Learn guidance for Cognitive Services User. Do not substitute management roles such as Owner or Contributor.
- [ ] Have developers use individual accounts (`az login`) rather than shared keys.
- [ ] Update code to use Entra ID and verify it in production. Use a specific credential such as `ManagedIdentityCredential` in production.
- [ ] For RAG with AI Search, assign data roles such as Search Index Data Reader and decide how to handle Search key authentication.
- [ ] Set `disableLocalAuth=true` and **confirm that both keys are rejected with an error indicating local authentication is disabled, while Entra ID succeeds**. The author's Foundry Tools tests returned 403 `AuthenticationTypeDisabled`; AI Search and other services may return different responses.
- [ ] Remove old keys from Key Vault and application settings, and regenerate keys.
- [ ] Assign Azure Policy in Audit mode and move to Deny after migration.
- [ ] If using remediation, explicitly configure parameters such as `publicNetworkAccess` and compare network settings and tags before and after.
- [ ] Make `disableLocalAuth: true` the default in IaC templates such as Bicep / Terraform.
- [ ] For resources that cannot migrate yet, establish regular key rotation and a migration deadline.
- [ ] Configure alerts for abnormal usage and cost, including budgets and metrics.

---

## Summary

- Abuse of AI services through leaked credentials can cause substantial financial loss.
- **Making keys unusable is more robust than simply protecting them.**
- Migrate in order: inventory → assign roles → update code → disable and verify rejection → enforce with Policy.
- Check the error code, such as `AuthenticationTypeDisabled`, as well as the HTTP status.
- Disabling, re-enabling, and regenerating keys can take time to propagate. During leak response, regenerate keys and confirm the old values are rejected.
- Review network and tag impacts before running remediation policies.
- If immediate migration is not possible, rotate keys regularly while planning the transition.

Next, we plan to cover document-level access control in Azure AI Search to reduce data leakage risks in RAG solutions.

---

## References

- Microsoft Learn: [Disable local authentication in Foundry Tools](https://learn.microsoft.com/en-us/azure/ai-services/disable-local-auth)
- Microsoft Learn: [Custom subdomain names for Foundry Tools](https://learn.microsoft.com/en-us/azure/ai-services/cognitive-services-custom-subdomains)
- Microsoft Learn: [Enable or disable role-based access control in Azure AI Search](https://learn.microsoft.com/en-us/azure/search/search-security-enable-roles)
- Microsoft Learn: [How to configure Azure OpenAI in Microsoft Foundry Models with Microsoft Entra ID authentication (classic)](https://learn.microsoft.com/en-us/azure/foundry-classic/openai/how-to/managed-identity)
- Microsoft Learn: [Configure keyless authentication with Microsoft Entra ID (Microsoft Foundry)](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/how-to/configure-entra-id)
- Microsoft Learn: [Rotate keys in Foundry Tools](https://learn.microsoft.com/en-us/azure/ai-services/rotate-keys)
- Microsoft Learn: [Built-in policy definitions for Azure AI services](https://learn.microsoft.com/en-us/azure/ai-services/policy-reference)
- Azure Policy (GitHub): [DisableLocalAuth_Audit.json](https://github.com/Azure/azure-policy/blob/master/built-in-policies/policyDefinitions/Azure%20Ai%20Services/DisableLocalAuth_Audit.json)
- Azure Policy (GitHub): [DisableLocalAuth_CognitiveServices_DINE.json](https://github.com/Azure/azure-policy/blob/master/built-in-policies/policyDefinitions/Azure%20Ai%20Services/DisableLocalAuth_CognitiveServices_DINE.json)
- JPCERT/CC Eyes: [Abuse of AI resources by attackers (Japanese)](https://blogs.jpcert.or.jp/ja/2026/12/ai_resource_hijacking.html) (December 10, 2026)

This article reflects information available at publication. Check Microsoft Learn for the latest guidance.
