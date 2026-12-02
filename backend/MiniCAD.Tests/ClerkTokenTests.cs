using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;

namespace MiniCAD.Tests;

[Collection("minicad-api")]
public sealed class ClerkTokenTests : IAsyncLifetime
{
    private readonly MiniCadApiFactory _api;
    private WebApplication? _jwks;
    private ClerkApiFactory? _factory;
    private RSA? _rsa;
    private string _authority = string.Empty;

    public ClerkTokenTests(MiniCadApiFactory api)
    {
        _api = api;
    }

    public async Task InitializeAsync()
    {
        if (!DockerProbe.IsAvailable)
            return;

        _rsa = RSA.Create(2048);
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        var app = builder.Build();
        app.MapGet("/.well-known/openid-configuration", (HttpRequest request) =>
        {
            var issuer = $"{request.Scheme}://{request.Host}";
            return Results.Text(
                $$"""{"issuer":"{{issuer}}","jwks_uri":"{{issuer}}/jwks","id_token_signing_alg_values_supported":["RS256"]}""",
                "application/json");
        });
        app.MapGet("/jwks", () =>
        {
            var parameters = _rsa.ExportParameters(false);
            var modulus = Base64UrlEncoder.Encode(parameters.Modulus);
            var exponent = Base64UrlEncoder.Encode(parameters.Exponent);
            return Results.Text(
                $$"""{"keys":[{"kty":"RSA","use":"sig","kid":"test","alg":"RS256","n":"{{modulus}}","e":"{{exponent}}"}]}""",
                "application/json");
        });
        await app.StartAsync();
        _jwks = app;
        _authority = app.Urls.Single().TrimEnd('/');
        Environment.SetEnvironmentVariable("Auth__ClerkAuthority", _authority);
        Environment.SetEnvironmentVariable("Auth__ClerkAudience", "minicad");
        _factory = new ClerkApiFactory(_api.StorageRoot, _authority);
    }

    public async Task DisposeAsync()
    {
        Environment.SetEnvironmentVariable("Auth__ClerkAuthority", null);
        Environment.SetEnvironmentVariable("Auth__ClerkAudience", null);
        if (_factory is not null)
            await _factory.DisposeAsync();
        if (_jwks is not null)
        {
            await _jwks.StopAsync();
            await _jwks.DisposeAsync();
        }
        _rsa?.Dispose();
    }

    [DockerFact]
    public async Task ClerkSignedTokenIsAcceptedAndAWrongAudienceIsRejected()
    {
        using var client = _factory!.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", Issue("clerk-user", "minicad"));
        var accepted = await client.GetAsync("/api/projects");
        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", Issue("clerk-user", "other-app"));
        var rejected = await client.GetAsync("/api/projects");
        Assert.Equal(HttpStatusCode.Unauthorized, rejected.StatusCode);
    }

    private string Issue(string subject, string audience)
    {
        var credentials = new SigningCredentials(new RsaSecurityKey(_rsa) { KeyId = "test" }, SecurityAlgorithms.RsaSha256);
        var token = new JwtSecurityToken(
            issuer: _authority,
            audience: audience,
            claims: [new Claim("sub", subject)],
            notBefore: DateTime.UtcNow.AddMinutes(-1),
            expires: DateTime.UtcNow.AddHours(1),
            signingCredentials: credentials);
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    private sealed class ClerkApiFactory : WebApplicationFactory<Program>
    {
        private readonly string _storageRoot;
        private readonly string _authority;

        public ClerkApiFactory(string storageRoot, string authority)
        {
            _storageRoot = storageRoot;
            _authority = authority;
        }

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Development");
            builder.ConfigureAppConfiguration(config =>
            {
                config.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["Auth:AllowDevSession"] = "false",
                    ["Auth:ClerkAuthority"] = _authority,
                    ["Auth:ClerkAudience"] = "minicad",
                    ["Storage:Root"] = _storageRoot,
                });
            });
        }
    }
}
