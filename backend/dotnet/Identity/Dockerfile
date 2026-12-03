# Build context: backend/  (docker build -f dotnet/Identity/Dockerfile backend)
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Restore first, from project files only, so the layer is reused while only code changes
COPY Directory.Build.props Directory.Packages.props ./
COPY aspire/Glossodos.ServiceDefaults/Glossodos.ServiceDefaults.csproj aspire/Glossodos.ServiceDefaults/
COPY dotnet/Glossodos.Messaging/Glossodos.Messaging.csproj dotnet/Glossodos.Messaging/
COPY dotnet/Identity/Identity.csproj dotnet/Identity/
RUN dotnet restore dotnet/Identity/Identity.csproj

COPY aspire/Glossodos.ServiceDefaults/ aspire/Glossodos.ServiceDefaults/
COPY dotnet/Glossodos.Messaging/ dotnet/Glossodos.Messaging/
COPY dotnet/Identity/ dotnet/Identity/
RUN dotnet publish dotnet/Identity/Identity.csproj -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
COPY --from=build /app .
USER $APP_UID
ENTRYPOINT ["dotnet", "Identity.dll"]
