using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Testcontainers.PostgreSql;

namespace MiniCAD.Tests;

public sealed class MiniCadApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder()
        .WithImage("postgres:16-alpine")
        .WithCleanUp(true)
        .Build();

    private readonly string _storageRoot = Path.Combine(Path.GetTempPath(), "minicad-api-tests", Guid.NewGuid().ToString("N"));
    private int _disposed;
    private bool _started;

    public string StorageRoot => _storageRoot;

    public async Task InitializeAsync()
    {
        if (!DockerProbe.IsAvailable)
            return;

        await _postgres.StartAsync();
        _started = true;
        SetTestEnvironment();
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await DisposeAsync();
    }

    public override async ValueTask DisposeAsync()
    {
        if (Interlocked.Exchange(ref _disposed, 1) == 1)
            return;

        if (_started)
            await _postgres.DisposeAsync();

        if (Directory.Exists(_storageRoot))
            Directory.Delete(_storageRoot, recursive: true);

        ClearTestEnvironment();
        await base.DisposeAsync();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.ConfigureAppConfiguration(config =>
        {
            config.AddInMemoryCollection(Settings());
        });
    }

    private void SetTestEnvironment()
    {
        foreach (var pair in Settings())
            Environment.SetEnvironmentVariable(pair.Key.Replace(":", "__", StringComparison.Ordinal), pair.Value);
    }

    private static void ClearTestEnvironment()
    {
        Environment.SetEnvironmentVariable("ConnectionStrings__Default", null);
        Environment.SetEnvironmentVariable("Auth__Issuer", null);
        Environment.SetEnvironmentVariable("Auth__Audience", null);
        Environment.SetEnvironmentVariable("Auth__SigningKey", null);
        Environment.SetEnvironmentVariable("Storage__Root", null);
        Environment.SetEnvironmentVariable("Storage__UrlLifetimeSeconds", null);
    }

    private Dictionary<string, string?> Settings()
    {
        return new Dictionary<string, string?>
        {
            ["ConnectionStrings:Default"] = _started ? _postgres.GetConnectionString() : "Host=localhost;Database=minicad",
            ["Auth:Issuer"] = TestJwt.Issuer,
            ["Auth:Audience"] = TestJwt.Audience,
            ["Auth:SigningKey"] = TestJwt.SigningKey,
            ["Storage:Root"] = _storageRoot,
            ["Storage:UrlLifetimeSeconds"] = "900",
        };
    }
}
