// Ticket Tracker on Azure free tiers:
//   - App Service plan F1 (Linux, free) hosting the API *and* the React build (one origin, no CORS)
//   - Azure SQL Database serverless using the free offer (auto-pauses when the free allowance is used)
//   - Passwordless database access: the web app's managed identity, Microsoft Entra-only SQL auth
//
// Deploy:  az deployment group create -g <rg> -f infra/azure/main.bicep -p appName=... (see docs)
// See docs/azure-deployment.md for the full walkthrough.

targetScope = 'resourceGroup'

@description('Short lowercase name used as a prefix for every resource, e.g. "tickettracker".')
@minLength(3)
@maxLength(20)
param appName string

@description('Azure region. Pick one where the Azure SQL free offer is available (e.g. westeurope, eastus).')
param location string = resourceGroup().location

@description('Object ID of the Microsoft Entra user or group that administers the database.')
param sqlAdminObjectId string

@description('Display name or UPN of that Entra admin (shown in the portal).')
param sqlAdminLogin string

@allowed(['User', 'Group', 'Application'])
param sqlAdminPrincipalType string = 'User'

@description('Random 32+ character key used to sign session tokens.')
@secure()
@minLength(32)
param jwtSigningKey string

var suffix = uniqueString(resourceGroup().id)
var webAppName = '${appName}-${suffix}'
var sqlServerName = '${appName}-sql-${suffix}'
var databaseName = 'TicketTracker'

resource plan 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: '${appName}-plan'
  location: location
  kind: 'linux'
  sku: {
    name: 'F1'
    tier: 'Free'
  }
  properties: {
    reserved: true // Linux
  }
}

resource sqlServer 'Microsoft.Sql/servers@2023-08-01-preview' = {
  name: sqlServerName
  location: location
  properties: {
    minimalTlsVersion: '1.2'
    publicNetworkAccess: 'Enabled'
    administrators: {
      administratorType: 'ActiveDirectory'
      azureADOnlyAuthentication: true // no SQL passwords exist at all
      login: sqlAdminLogin
      sid: sqlAdminObjectId
      tenantId: tenant().tenantId
      principalType: sqlAdminPrincipalType
    }
  }
}

// Lets Azure-hosted services (the App Service) reach the server. Everything else is blocked.
resource allowAzureServices 'Microsoft.Sql/servers/firewallRules@2023-08-01-preview' = {
  parent: sqlServer
  name: 'AllowAzureServices'
  properties: {
    startIpAddress: '0.0.0.0'
    endIpAddress: '0.0.0.0'
  }
}

resource database 'Microsoft.Sql/servers/databases@2023-08-01-preview' = {
  parent: sqlServer
  name: databaseName
  location: location
  sku: {
    name: 'GP_S_Gen5'
    tier: 'GeneralPurpose'
    family: 'Gen5'
    capacity: 2
  }
  properties: {
    useFreeLimit: true
    freeLimitExhaustionBehavior: 'AutoPause' // never bills; pauses until next month instead
    autoPauseDelay: 60
    minCapacity: json('0.5')
    maxSizeBytes: 34359738368 // 32 GB, the free-offer maximum
    zoneRedundant: false
    requestedBackupStorageRedundancy: 'Local'
  }
}

resource webApp 'Microsoft.Web/sites@2023-12-01' = {
  name: webAppName
  location: location
  kind: 'app,linux'
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    clientAffinityEnabled: false
    siteConfig: {
      linuxFxVersion: 'DOTNETCORE|10.0'
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      http20Enabled: true
      alwaysOn: false // not available on the free tier
      appSettings: [
        { name: 'ASPNETCORE_ENVIRONMENT', value: 'Production' }
        { name: 'AllowedHosts', value: '${webAppName}.azurewebsites.net' }
        { name: 'Jwt__SigningKey', value: jwtSigningKey }
        { name: 'Swagger__Enabled', value: 'true' }
      ]
      connectionStrings: [
        {
          name: 'Default'
          type: 'SQLAzure'
          // No password: the app authenticates as its own managed identity.
          connectionString: 'Server=tcp:${sqlServer.properties.fullyQualifiedDomainName},1433;Database=${databaseName};Authentication=Active Directory Managed Identity;Encrypt=True;TrustServerCertificate=False;Connection Timeout=60'
        }
      ]
    }
  }
}

// Disable FTP and basic-auth publishing: deployments go through Entra ID (GitHub OIDC) only.
resource ftpPublishing 'Microsoft.Web/sites/basicPublishingCredentialsPolicies@2023-12-01' = {
  parent: webApp
  name: 'ftp'
  properties: {
    allow: false
  }
}

resource scmPublishing 'Microsoft.Web/sites/basicPublishingCredentialsPolicies@2023-12-01' = {
  parent: webApp
  name: 'scm'
  properties: {
    allow: false
  }
}

output webAppName string = webApp.name
output webAppUrl string = 'https://${webApp.properties.defaultHostName}'
output webAppId string = webApp.id
output sqlServerName string = sqlServer.name
output sqlServerId string = sqlServer.id
output databaseName string = database.name
