namespace MiniCAD.Infrastructure.Storage;

public sealed class StorageOptions
{
    public const string SectionName = "Storage";

    public string Root { get; set; } = "data/objects";

    public int UrlLifetimeSeconds { get; set; } = 900;

    public string? SigningKey { get; set; }
}
