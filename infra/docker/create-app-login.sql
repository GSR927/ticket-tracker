-- The API connects as this login. It can read and write ticket data but cannot change the schema,
-- read other databases or administer the server. Migrations run separately with an admin login.
SET NOCOUNT ON;

IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'ticket_tracker_app')
    CREATE LOGIN [ticket_tracker_app] WITH PASSWORD = N'$(AppPassword)', CHECK_POLICY = ON, DEFAULT_DATABASE = [TicketTracker];
ELSE
    ALTER LOGIN [ticket_tracker_app] WITH PASSWORD = N'$(AppPassword)'; -- keep in sync with .env
GO

USE [TicketTracker];
GO

IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'ticket_tracker_app')
    CREATE USER [ticket_tracker_app] FOR LOGIN [ticket_tracker_app];

ALTER ROLE db_datareader ADD MEMBER [ticket_tracker_app];
ALTER ROLE db_datawriter ADD MEMBER [ticket_tracker_app];
GO
