namespace MiniCAD.Domain.Storage;

public interface IObjectStorage
{
    Task WriteAsync(string key, ReadOnlyMemory<byte> content, CancellationToken cancellationToken);

    Task<byte[]> ReadAsync(string key, CancellationToken cancellationToken);

    PresignedUrl PresignPut(string key);

    PresignedUrl PresignGet(string key);

    bool Verify(string method, string key, long expiresUnixSeconds, string? signature);
}
