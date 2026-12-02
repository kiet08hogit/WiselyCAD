using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using MiniCAD.Domain.Storage;
using MiniCAD.Infrastructure.Auth;
using MiniCAD.Infrastructure.Storage;

namespace MiniCAD.Tests;

public sealed class LocalDiskObjectStorageTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "minicad-storage-tests", Guid.NewGuid().ToString("N"));
    private readonly FixedTimeProvider _time = new(DateTimeOffset.Parse("2026-06-01T00:00:00Z"));

    [Fact]
    public async Task WriteThenReadReturnsTheSameBytes()
    {
        var storage = CreateStorage();
        var key = "projects/11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222";
        var bytes = "abc"u8.ToArray();

        await storage.WriteAsync(key, bytes, CancellationToken.None);

        var read = await storage.ReadAsync(key, CancellationToken.None);
        Assert.Equal(bytes, read);
        Assert.Equal(
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            Checksums.Sha256Hex(read));
    }

    [Fact]
    public void PresignedUrlVerifiesMethodKeyAndExpiry()
    {
        var storage = CreateStorage();
        var key = "projects/11111111-1111-1111-1111-111111111111/33333333-3333-3333-3333-333333333333";
        var url = storage.PresignGet(key);
        var (expires, signature) = Parse(url.Url);

        Assert.Equal(key, url.ObjectKey);
        Assert.StartsWith("/api/storage/", url.Url, StringComparison.Ordinal);
        Assert.True(storage.Verify("GET", key, expires, signature));
        Assert.False(storage.Verify("PUT", key, expires, signature));
        Assert.False(storage.Verify("GET", key, expires, new string('a', signature.Length)));

        _time.UtcNow = _time.UtcNow.AddSeconds(31);
        Assert.False(storage.Verify("GET", key, expires, signature));
    }

    [Fact]
    public async Task UnsafeKeysAreRejected()
    {
        var storage = CreateStorage();
        await Assert.ThrowsAsync<InvalidObjectKeyException>(() => storage.WriteAsync("../secrets", "nope"u8.ToArray(), CancellationToken.None));
    }

    public void Dispose()
    {
        if (Directory.Exists(_root))
            Directory.Delete(_root, recursive: true);
    }

    private LocalDiskObjectStorage CreateStorage()
    {
        return new LocalDiskObjectStorage(
            Options.Create(new StorageOptions
            {
                Root = _root,
                UrlLifetimeSeconds = 30,
            }),
            Options.Create(new AuthOptions
            {
                Issuer = "minicad-dev",
                Audience = "minicad",
                SigningKey = new string('k', 32),
            }),
            _time,
            NullLogger<LocalDiskObjectStorage>.Instance);
    }

    private static (long Expires, string Signature) Parse(string url)
    {
        var query = url.Split('?', 2)[1];
        var pairs = query.Split('&')
            .Select(part => part.Split('=', 2))
            .ToDictionary(part => part[0], part => Uri.UnescapeDataString(part[1]), StringComparer.Ordinal);
        return (long.Parse(pairs["expires"]), pairs["signature"]);
    }

    private sealed class FixedTimeProvider : TimeProvider
    {
        public FixedTimeProvider(DateTimeOffset utcNow)
        {
            UtcNow = utcNow;
        }

        public DateTimeOffset UtcNow { get; set; }

        public override DateTimeOffset GetUtcNow()
        {
            return UtcNow;
        }
    }
}
