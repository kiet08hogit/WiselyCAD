using MiniCAD.Domain.Entities;
using MiniCAD.Domain.Storage;

namespace MiniCAD.Api.Contracts;

public sealed record ProjectResponse(
    Guid Id,
    string Name,
    int CurrentRevision,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt)
{
    public static ProjectResponse From(Project project)
    {
        return new ProjectResponse(project.Id, project.Name, project.CurrentRevision, project.CreatedAt, project.UpdatedAt);
    }
}

public sealed record ProjectVersionResponse(
    Guid Id,
    int VersionNumber,
    string ObjectKey,
    string Checksum,
    DateTimeOffset CreatedAt)
{
    public static ProjectVersionResponse From(ProjectVersion version)
    {
        return new ProjectVersionResponse(version.Id, version.VersionNumber, version.ObjectKey, version.Checksum, version.CreatedAt);
    }
}

public sealed record PresignedUrlResponse(string Url, string ObjectKey, DateTimeOffset ExpiresAt)
{
    public static PresignedUrlResponse From(PresignedUrl url)
    {
        return new PresignedUrlResponse(url.Url, url.ObjectKey, url.ExpiresAt);
    }
}

public sealed record CreateProjectRequest(string? Name);

public sealed record RenameProjectRequest(string? Name);
