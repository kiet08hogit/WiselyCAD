using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using MiniCAD.Domain.Storage;

namespace MiniCAD.Infrastructure.Storage;

public sealed class S3ObjectStorage : IObjectStorage
{
    private readonly AmazonS3Client _client;
    private readonly string _bucket;
    private readonly string? _publicUrl;
    private readonly bool _useHttp;
    private readonly TimeSpan _lifetime;
    private readonly ILogger<S3ObjectStorage> _logger;

    public S3ObjectStorage(IOptions<StorageOptions> storage, ILogger<S3ObjectStorage> logger)
    {
        var options = storage.Value;
        if (string.IsNullOrWhiteSpace(options.ServiceUrl) || string.IsNullOrWhiteSpace(options.AccessKey) || string.IsNullOrWhiteSpace(options.SecretKey))
            throw new InvalidOperationException("Storage:ServiceUrl, AccessKey, and SecretKey are required for S3.");

        _bucket = options.Bucket;
        _publicUrl = string.IsNullOrWhiteSpace(options.PublicUrl) ? null : options.PublicUrl.TrimEnd('/');
        _useHttp = options.ServiceUrl.StartsWith("http://", StringComparison.OrdinalIgnoreCase);
        var seconds = options.UrlLifetimeSeconds <= 0 ? 900 : options.UrlLifetimeSeconds;
        _lifetime = TimeSpan.FromSeconds(seconds);
        _client = new AmazonS3Client(options.AccessKey, options.SecretKey, new AmazonS3Config
        {
            ServiceURL = options.ServiceUrl,
            ForcePathStyle = true,
            UseHttp = options.ServiceUrl.StartsWith("http://", StringComparison.OrdinalIgnoreCase),
            AuthenticationRegion = string.IsNullOrWhiteSpace(options.Region) ? "us-east-1" : options.Region,
        });
        _logger = logger;
    }

    public async Task WriteAsync(string key, ReadOnlyMemory<byte> content, CancellationToken cancellationToken)
    {
        if (!ObjectKeys.IsSafe(key))
            throw new InvalidObjectKeyException(key);

        using var stream = new MemoryStream(content.ToArray());
        await _client.PutObjectAsync(new PutObjectRequest
        {
            BucketName = _bucket,
            Key = key,
            InputStream = stream,
            AutoCloseStream = false,
        }, cancellationToken);
        _logger.LogInformation("Wrote object {ObjectKey} bytes {ByteCount} to {Bucket}", key, content.Length, _bucket);
    }

    public async Task<byte[]> ReadAsync(string key, CancellationToken cancellationToken)
    {
        if (!ObjectKeys.IsSafe(key))
            throw new InvalidObjectKeyException(key);

        try
        {
            using var response = await _client.GetObjectAsync(_bucket, key, cancellationToken);
            using var buffer = new MemoryStream();
            await response.ResponseStream.CopyToAsync(buffer, cancellationToken);
            return buffer.ToArray();
        }
        catch (AmazonS3Exception error) when (error.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            throw new ObjectNotFoundException(key);
        }
    }

    public PresignedUrl PresignPut(string key)
    {
        return Presign(HttpVerb.PUT, key);
    }

    public PresignedUrl PresignGet(string key)
    {
        return Presign(HttpVerb.GET, key);
    }

    public bool Verify(string method, string key, long expiresUnixSeconds, string? signature)
    {
        return false;
    }

    private PresignedUrl Presign(HttpVerb verb, string key)
    {
        if (!ObjectKeys.IsSafe(key))
            throw new InvalidObjectKeyException(key);

        var expiresAt = DateTimeOffset.UtcNow.Add(_lifetime);
        var url = _client.GetPreSignedURL(new GetPreSignedUrlRequest
        {
            BucketName = _bucket,
            Key = key,
            Verb = verb,
            Expires = expiresAt.UtcDateTime,
            Protocol = _useHttp ? Protocol.HTTP : Protocol.HTTPS,
        });
        if (_useHttp && url.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            url = "http://" + url["https://".Length..];
        url = PublishUrl(url, _publicUrl);
        return new PresignedUrl(url, key, expiresAt);
    }

    internal static string PublishUrl(string url, string? publicUrl)
    {
        if (string.IsNullOrWhiteSpace(publicUrl) || !Uri.TryCreate(url, UriKind.Absolute, out var signed) || !Uri.TryCreate(publicUrl, UriKind.Absolute, out var published))
            return url;

        var origin = signed.GetLeftPart(UriPartial.Authority);
        if (!url.StartsWith(origin, StringComparison.OrdinalIgnoreCase))
            return url;

        return published.GetLeftPart(UriPartial.Authority) + url[origin.Length..];
    }
}
