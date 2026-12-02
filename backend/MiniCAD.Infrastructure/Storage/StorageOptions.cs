namespace MiniCAD.Infrastructure.Storage;

public sealed class StorageOptions
{
    public const string SectionName = "Storage";

    public string Root { get; set; } = "data/objects";

    public int UrlLifetimeSeconds { get; set; } = 900;

    public string? SigningKey { get; set; }

    public string Provider { get; set; } = "Local";

    public string? ServiceUrl { get; set; }

    public string? PublicUrl { get; set; }

    public string Region { get; set; } = "us-east-1";

    public string Bucket { get; set; } = "minicad";

    public string? AccessKey { get; set; }

    public string? SecretKey { get; set; }
}
