# Build context: backend/  (docker build -f dotnet/Catalog/Dockerfile backend)
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Restore first, from project files only, so the layer is reused while only code changes
COPY Directory.Build.props Directory.Packages.props ./
COPY aspire/Glossodos.ServiceDefaults/Glossodos.ServiceDefaults.csproj aspire/Glossodos.ServiceDefaults/
COPY dotnet/Catalog/Catalog.csproj dotnet/Catalog/
RUN dotnet restore dotnet/Catalog/Catalog.csproj

COPY aspire/Glossodos.ServiceDefaults/ aspire/Glossodos.ServiceDefaults/
COPY dotnet/Catalog/ dotnet/Catalog/
RUN dotnet publish dotnet/Catalog/Catalog.csproj -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
COPY --from=build /app .
USER $APP_UID
ENTRYPOINT ["dotnet", "Catalog.dll"]
