using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using MiniCAD.Domain.Storage;
using MiniCAD.Infrastructure.Auth;

namespace MiniCAD.Infrastructure.Storage;

public sealed class LocalDiskObjectStorage : IObjectStorage
{
    private readonly string _root;
    private readonly TimeSpan _lifetime;
    private readonly HmacRequestSigner _signer;
    private readonly TimeProvider _time;
    private readonly ILogger<LocalDiskObjectStorage> _logger;

    public LocalDiskObjectStorage(
        IOptions<StorageOptions> storage,
        IOptions<AuthOptions> auth,
        TimeProvider time,
        ILogger<LocalDiskObjectStorage> logger)
    {
        var root = storage.Value.Root;
        if (string.IsNullOrWhiteSpace(root))
            throw new InvalidOperationException("Storage:Root is required.");

        _root = Path.GetFullPath(root);
        Directory.CreateDirectory(_root);
        var seconds = storage.Value.UrlLifetimeSeconds <= 0 ? 900 : storage.Value.UrlLifetimeSeconds;
        _lifetime = TimeSpan.FromSeconds(seconds);

        var signingKey = string.IsNullOrWhiteSpace(storage.Value.SigningKey)
            ? auth.Value.SigningKey
            : storage.Value.SigningKey;
        if (string.IsNullOrWhiteSpace(signingKey))
            throw new InvalidOperationException("Auth:SigningKey is required to sign storage URLs.");

        _signer = new HmacRequestSigner(signingKey);
        _time = time;
        _logger = logger;
    }

    public async Task WriteAsync(string key, ReadOnlyMemory<byte> content, CancellationToken cancellationToken)
    {
        var path = ResolvePath(key);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        await File.WriteAllBytesAsync(path, content.ToArray(), cancellationToken);
        _logger.LogInformation("Wrote object {ObjectKey} bytes {ByteCount}", key, content.Length);
    }

    public async Task<byte[]> ReadAsync(string key, CancellationToken cancellationToken)
    {
        var path = ResolvePath(key);
        if (!File.Exists(path))
            throw new ObjectNotFoundException(key);

        return await File.ReadAllBytesAsync(path, cancellationToken);
    }

    public PresignedUrl PresignPut(string key)
    {
        return Presign("PUT", key);
    }

    public PresignedUrl PresignGet(string key)
    {
        return Presign("GET", key);
    }

    public bool Verify(string method, string key, long expiresUnixSeconds, string? signature)
    {
        if (string.IsNullOrWhiteSpace(signature))
            return false;

        if (expiresUnixSeconds <= _time.GetUtcNow().ToUnixTimeSeconds())
            return false;

        var expected = _signer.Sign(method, key, expiresUnixSeconds);
        var actual = signature.Trim().ToLowerInvariant();
        var expectedBytes = Encoding.ASCII.GetBytes(expected);
        var actualBytes = Encoding.ASCII.GetBytes(actual);
        return expectedBytes.Length == actualBytes.Length
            && CryptographicOperations.FixedTimeEquals(expectedBytes, actualBytes);
    }

    private PresignedUrl Presign(string method, string key)
    {
        if (!ObjectKeys.IsSafe(key))
            throw new InvalidObjectKeyException(key);

        var expiresAt = _time.GetUtcNow().Add(_lifetime);
        var expires = expiresAt.ToUnixTimeSeconds();
        var signature = _signer.Sign(method, key, expires);
        var encodedKey = string.Join('/', key.Split('/').Select(Uri.EscapeDataString));
        var url = $"/api/storage/{encodedKey}?expires={expires}&signature={signature}";
        return new PresignedUrl(url, key, expiresAt);
    }

    private string ResolvePath(string key)
    {
        if (!ObjectKeys.IsSafe(key))
            throw new InvalidObjectKeyException(key);

        var relative = key.Replace('/', Path.DirectorySeparatorChar);
        var full = Path.GetFullPath(Path.Combine(_root, relative));
        var rootWithSeparator = _root.EndsWith(Path.DirectorySeparatorChar)
            ? _root
            : _root + Path.DirectorySeparatorChar;
        if (!full.StartsWith(rootWithSeparator, StringComparison.Ordinal))
            throw new InvalidObjectKeyException(key);

        return full;
    }
}
