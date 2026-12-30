# مسیر جایگزین Railway/Render؛ انتخاب اول MonsterASP است و به Docker نیاز ندارد.
FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src
COPY src/MimeshKon.Api/MimeshKon.Api.csproj src/MimeshKon.Api/
RUN dotnet restore src/MimeshKon.Api/MimeshKon.Api.csproj
COPY src/ src/
RUN dotnet publish src/MimeshKon.Api/MimeshKon.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS final
WORKDIR /app
COPY --from=build /app/publish .
# Railway پورت را با PORT می‌دهد و Program.cs همان را می‌خواند.
ENV ASPNETCORE_ENVIRONMENT=Production
ENTRYPOINT ["dotnet", "MimeshKon.Api.dll"]
