FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build

WORKDIR /src

COPY Directory.Build.props ./
COPY MiniCAD.Domain/MiniCAD.Domain.csproj MiniCAD.Domain/
COPY MiniCAD.Application/MiniCAD.Application.csproj MiniCAD.Application/
COPY MiniCAD.Infrastructure/MiniCAD.Infrastructure.csproj MiniCAD.Infrastructure/
COPY MiniCAD.Api/MiniCAD.Api.csproj MiniCAD.Api/
RUN dotnet restore MiniCAD.Api/MiniCAD.Api.csproj

COPY MiniCAD.Domain/ MiniCAD.Domain/
COPY MiniCAD.Application/ MiniCAD.Application/
COPY MiniCAD.Infrastructure/ MiniCAD.Infrastructure/
COPY MiniCAD.Api/ MiniCAD.Api/
RUN dotnet publish MiniCAD.Api/MiniCAD.Api.csproj --configuration Release --no-restore --output /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS runtime

WORKDIR /app

ENV ASPNETCORE_URLS=http://+:5080
EXPOSE 5080

COPY --from=build --chown=app:app /app/publish .
RUN mkdir -p /app/data/objects && chown -R app:app /app/data
USER app

ENTRYPOINT ["dotnet", "MiniCAD.Api.dll"]
