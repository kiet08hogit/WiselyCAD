namespace MiniCAD.Domain.Entities;

public sealed class User
{
    public Guid Id { get; set; }

    public required string ExternalId { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
