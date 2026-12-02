namespace MiniCAD.Domain.Entities;

public sealed class ProjectVersion
{
    public Guid Id { get; set; }

    public Guid ProjectId { get; set; }

    public Project? Project { get; set; }

    public int VersionNumber { get; set; }

    public required string ObjectKey { get; set; }

    public required string Checksum { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
