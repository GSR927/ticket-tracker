#!/bin/bash
# Creates (or updates) the API's least-privileged SQL login. Run by the db-init service.
set -euo pipefail

case "${APP_DB_PASSWORD}" in
  *\'*) echo "APP_DB_PASSWORD must not contain single quotes." >&2; exit 1 ;;
esac

/opt/mssql-tools18/bin/sqlcmd -S db -U sa -P "${MSSQL_SA_PASSWORD}" -C -b \
  -i /scripts/create-app-login.sql \
  -v AppPassword="${APP_DB_PASSWORD}"

echo "Application login is ready."
