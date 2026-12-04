# syntax=docker/dockerfile:1

# ---- Build: restore (cached layer), then publish the API ----------------------------------------
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY global.json Directory.Build.props Directory.Packages.props ./
COPY .config/dotnet-tools.json .config/
COPY src/TicketTracker.Api/TicketTracker.Api.csproj src/TicketTracker.Api/
RUN dotnet restore src/TicketTracker.Api/TicketTracker.Api.csproj
COPY src/ src/
RUN dotnet publish src/TicketTracker.Api/TicketTracker.Api.csproj -c Release -o /app/publish --no-restore

# ---- Migration bundle: a single executable that applies the EF Core migrations ------------------
FROM build AS bundle
RUN dotnet tool restore \
 && dotnet ef migrations bundle --project src/TicketTracker.Api/TicketTracker.Api.csproj \
      --configuration Release --output /app/efbundle

# ---- Migrator image: runs once with an admin connection, then exits ----------------------------
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS migrator
WORKDIR /app
COPY --from=bundle /app/efbundle ./efbundle
USER $APP_UID
ENTRYPOINT ["/bin/sh", "-c", "exec ./efbundle --connection \"$MIGRATIONS_CONNECTION_STRING\""]

# ---- Runtime image: non-root, no SDK, only the published app ------------------------------------
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
ENV ASPNETCORE_HTTP_PORTS=8080 \
    DOTNET_NOLOGO=true
COPY --from=build /app/publish .
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "TicketTracker.Api.dll"]
