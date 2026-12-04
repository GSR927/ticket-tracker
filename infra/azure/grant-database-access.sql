-- Run ONCE in the TicketTracker database, signed in as the Microsoft Entra admin
-- (Azure Portal -> SQL databases -> TicketTracker -> Query editor -> "Continue as <you>").
-- Replace the two names in square brackets first (see docs/azure-deployment.md).

-- 1) The web app's managed identity: read and write ticket data only.
CREATE USER [<WEB_APP_NAME>] FROM EXTERNAL PROVIDER;
ALTER ROLE db_datareader ADD MEMBER [<WEB_APP_NAME>];
ALTER ROLE db_datawriter ADD MEMBER [<WEB_APP_NAME>];

-- 2) The GitHub Actions deploy identity: may also change the schema (to apply migrations).
CREATE USER [<GITHUB_DEPLOY_APP_NAME>] FROM EXTERNAL PROVIDER;
ALTER ROLE db_datareader ADD MEMBER [<GITHUB_DEPLOY_APP_NAME>];
ALTER ROLE db_datawriter ADD MEMBER [<GITHUB_DEPLOY_APP_NAME>];
ALTER ROLE db_ddladmin  ADD MEMBER [<GITHUB_DEPLOY_APP_NAME>];
