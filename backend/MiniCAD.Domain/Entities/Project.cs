namespace MiniCAD.Domain.Entities;

public sealed class Project
{
    public Guid Id { get; set; }

    public Guid OwnerId { get; set; }

    public User? Owner { get; set; }

    public required string Name { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    public int CurrentRevision { get; set; }

    public List<ProjectVersion> Versions { get; set; } = [];
}
