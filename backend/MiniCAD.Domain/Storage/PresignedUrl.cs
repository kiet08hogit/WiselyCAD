namespace MiniCAD.Domain.Storage;

public sealed record PresignedUrl(string Url, string ObjectKey, DateTimeOffset ExpiresAt);
