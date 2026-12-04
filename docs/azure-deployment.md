# Deploying to Azure (free tier)

This is a one-time setup that takes about 20 minutes. After it, every push to `main` deploys automatically.

**What you get**

| Piece | Azure service | Cost |
|---|---|---|
| API + React app (one origin) | App Service, Linux **F1 Free** plan | Free |
| Database | Azure SQL Database, serverless, **free offer** (auto-pauses when the monthly allowance is used, so it never bills) | Free |
| Deployments | GitHub Actions with OpenID Connect (no passwords or publish profiles stored anywhere) | Free |

**Security model**

- The SQL server uses **Microsoft Entra-only authentication**. There are no SQL passwords at all.
- The web app connects as its own **managed identity**, which can read and write data only.
- The GitHub workflow signs in through **OIDC** (short-lived tokens). Its identity can deploy the app and apply migrations, and nothing else.
- FTP and basic-auth publishing are disabled, the app is HTTPS-only with TLS 1.2+, and the JWT signing key lives in an App Service setting (encrypted at rest), never in the repository.

> Commands below are for **PowerShell on Windows** and need the [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli-windows).
> Replace values in `<angle brackets>`.

## 1. Sign in and create a resource group

```powershell
az login
az account show --query "{subscription:id, tenant:tenantId}" -o table   # note both values for step 4

$rg = "rg-tickettracker"
$location = "westeurope"          # any region where the Azure SQL free offer is available
az group create --name $rg --location $location
```

## 2. Provision the infrastructure

```powershell
$me = az ad signed-in-user show --query "{id:id, upn:userPrincipalName}" -o json | ConvertFrom-Json

# A random 64-character signing key for session tokens (works in Windows PowerShell 5.1 and 7+).
$bytes = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$jwtKey = [Convert]::ToBase64String($bytes)

az deployment group create `
  --resource-group $rg `
  --template-file infra/azure/main.bicep `
  --parameters appName=tickettracker sqlAdminObjectId=$($me.id) sqlAdminLogin=$($me.upn) jwtSigningKey=$jwtKey `
  --query properties.outputs -o json
```

Note the outputs `webAppName`, `webAppId`, `sqlServerName`, `sqlServerId` and `webAppUrl`.

## 3. Create the GitHub deploy identity (OIDC, no secrets)

```powershell
$repo = "<github-user>/<repo-name>"
$app = az ad app create --display-name "tickettracker-github-deploy" -o json | ConvertFrom-Json
az ad sp create --id $app.appId | Out-Null

# Trust tokens that GitHub issues for this repository's "production" environment only.
@{
  name      = "github-production"
  issuer    = "https://token.actions.githubusercontent.com"
  subject   = "repo:${repo}:environment:production"
  audiences = @("api://AzureADTokenExchange")
} | ConvertTo-Json | Set-Content federated.json
az ad app federated-credential create --id $app.appId --parameters federated.json
Remove-Item federated.json

# Least privilege: deploy code to this one web app and manage firewall rules on this one SQL server.
az role assignment create --assignee $app.appId --role "Website Contributor"    --scope <webAppId>
az role assignment create --assignee $app.appId --role "SQL Server Contributor" --scope <sqlServerId>

$app.appId   # note this: it is AZURE_CLIENT_ID
```

## 4. Give both identities access to the database

1. In the Azure Portal, open **SQL databases → TicketTracker → Query editor** and sign in with your Entra account.
   If it asks, allow your client IP address.
2. Open [`infra/azure/grant-database-access.sql`](../infra/azure/grant-database-access.sql). Replace
   `<WEB_APP_NAME>` with the `webAppName` output and `<GITHUB_DEPLOY_APP_NAME>` with `tickettracker-github-deploy`.
   Then run it.

## 5. Configure the GitHub repository

In **Settings → Environments**, create an environment called `production`. Then, under
**Settings → Secrets and variables → Actions**:

| Kind | Name | Value |
|---|---|---|
| Secret | `AZURE_CLIENT_ID` | appId from step 3 |
| Secret | `AZURE_TENANT_ID` | your tenant ID |
| Secret | `AZURE_SUBSCRIPTION_ID` | your subscription ID |
| Variable | `AZURE_WEBAPP_NAME` | `webAppName` output |
| Variable | `AZURE_SQL_SERVER` | `sqlServerName` output |
| Variable | `AZURE_RESOURCE_GROUP` | `rg-tickettracker` |

## 6. Deploy

Push to `main`, or run **Actions → Deploy to Azure → Run workflow**. The workflow:

1. builds the React app and publishes the API with it in `wwwroot`
2. opens the SQL firewall for the runner only, applies the EF Core migrations, and closes the firewall again
3. deploys to App Service and waits for `/health` to report healthy

Your live URL is the `webAppUrl` output (for example `https://tickettracker-abc123.azurewebsites.net`), and
Swagger UI is at `/swagger`.

## Notes and limits

- **Cold starts.** The free tier sleeps when idle, and the serverless database pauses after 60 minutes.
  The first request after a pause can take 30–60 seconds. The API retries transient SQL errors automatically.
- **Region.** Only one free SQL database per subscription is allowed. If `DOTNETCORE|10.0` isn't offered in your
  region yet, choose another region.
- **Tear down.** To remove everything: `az group delete --name rg-tickettracker`.
