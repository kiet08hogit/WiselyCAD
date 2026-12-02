using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Logging;
using MiniCAD.Domain.Entities;
using MiniCAD.Domain.Repositories;
using MiniCAD.Domain.Rules;
using MiniCAD.Domain.Storage;

namespace MiniCAD.Application.Projects;

public sealed class ProjectUseCases : IProjectUseCases
{
    private readonly IProjectRepository _projects;
    private readonly IProjectVersionRepository _versions;
    private readonly IObjectStorage _storage;
    private readonly TimeProvider _time;
    private readonly ILogger<ProjectUseCases> _logger;

    public ProjectUseCases(
        IProjectRepository projects,
        IProjectVersionRepository versions,
        IObjectStorage storage,
        TimeProvider time,
        ILogger<ProjectUseCases> logger)
    {
        _projects = projects;
        _versions = versions;
        _storage = storage;
        _time = time;
        _logger = logger;
    }

    public Task<IReadOnlyList<Project>> ListAsync(User owner, CancellationToken cancellationToken)
    {
        return _projects.ListByOwnerAsync(owner.Id, cancellationToken);
    }

    public async Task<Project> CreateAsync(User owner, string? name, CancellationToken cancellationToken)
    {
        var normalized = ProjectRules.RequireName(name);
        var now = _time.GetUtcNow();
        var project = new Project
        {
            Id = Guid.NewGuid(),
            OwnerId = owner.Id,
            Name = normalized,
            CreatedAt = now,
            UpdatedAt = now,
            CurrentRevision = 0,
        };

        await _projects.AddAsync(project, cancellationToken);
        _logger.LogInformation("Created project {ProjectId} for user {UserId}", project.Id, owner.Id);
        return project;
    }

    public Task<Project?> GetAsync(User owner, Guid projectId, CancellationToken cancellationToken)
    {
        return _projects.FindOwnedAsync(projectId, owner.Id, cancellationToken);
    }

    public async Task<Project?> RenameAsync(User owner, Guid projectId, string? name, CancellationToken cancellationToken)
    {
        var normalized = ProjectRules.RequireName(name);
        var project = await _projects.FindOwnedAsync(projectId, owner.Id, cancellationToken);
        if (project is null)
            return null;

        project.Name = normalized;
        project.UpdatedAt = _time.GetUtcNow();
        await _projects.SaveChangesAsync(cancellationToken);
        _logger.LogInformation("Renamed project {ProjectId}", project.Id);
        return project;
    }

    public async Task<bool> DeleteAsync(User owner, Guid projectId, CancellationToken cancellationToken)
    {
        var deleted = await _projects.DeleteOwnedAsync(projectId, owner.Id, cancellationToken);
        if (deleted)
            _logger.LogInformation("Deleted project {ProjectId} for user {UserId}", projectId, owner.Id);
        return deleted;
    }

    public async Task<ProjectVersion?> SaveAsync(
        User owner,
        Guid projectId,
        ReadOnlyMemory<byte> body,
        CancellationToken cancellationToken)
    {
        ProjectRules.RequireJsonBody(body);
        var project = await _projects.FindOwnedAsync(projectId, owner.Id, cancellationToken);
        if (project is null)
            return null;

        var bytes = body.ToArray();
        var checksum = Checksums.Sha256Hex(bytes);
        var key = ObjectKeys.Create(projectId);
        await _storage.WriteAsync(key, bytes, cancellationToken);

        var version = await _projects.AppendVersionAsync(projectId, owner.Id, key, checksum, cancellationToken);
        if (version is null)
            return null;

        _logger.LogInformation(
            "Saved project {ProjectId} version {VersionNumber} checksum {Checksum} bytes {ByteCount}",
            projectId,
            version.VersionNumber,
            version.Checksum,
            bytes.Length);
        return version;
    }

    public async Task<IReadOnlyList<ProjectVersion>?> ListVersionsAsync(
        User owner,
        Guid projectId,
        CancellationToken cancellationToken)
    {
        var project = await _projects.FindOwnedAsync(projectId, owner.Id, cancellationToken);
        if (project is null)
            return null;

        return await _versions.ListByProjectAsync(projectId, cancellationToken);
    }

    public async Task<RestoreOutcome> RestoreAsync(
        User owner,
        Guid projectId,
        Guid versionId,
        CancellationToken cancellationToken)
    {
        var project = await _projects.FindOwnedAsync(projectId, owner.Id, cancellationToken);
        if (project is null)
            return new RestoreOutcome.ProjectMissing();

        var source = await _versions.FindAsync(projectId, versionId, cancellationToken);
        if (source is null)
            return new RestoreOutcome.VersionMissing();

        var bytes = await ReadVerifiedAsync(source, cancellationToken);
        var key = ObjectKeys.Create(projectId);
        await _storage.WriteAsync(key, bytes, cancellationToken);
        var version = await _projects.AppendVersionAsync(projectId, owner.Id, key, source.Checksum, cancellationToken);
        if (version is null)
            return new RestoreOutcome.ProjectMissing();

        _logger.LogInformation(
            "Restored project {ProjectId} version {SourceVersionId} as version {VersionNumber}",
            projectId,
            versionId,
            version.VersionNumber);
        return new RestoreOutcome.Created(version);
    }

    public async Task<PresignedUrl?> CreateUploadUrlAsync(User owner, Guid projectId, CancellationToken cancellationToken)
    {
        var project = await _projects.FindOwnedAsync(projectId, owner.Id, cancellationToken);
        if (project is null)
            return null;

        return _storage.PresignPut(ObjectKeys.Create(projectId));
    }

    public async Task<DownloadUrlOutcome> CreateDownloadUrlAsync(
        User owner,
        Guid projectId,
        Guid? versionId,
        CancellationToken cancellationToken)
    {
        var project = await _projects.FindOwnedAsync(projectId, owner.Id, cancellationToken);
        if (project is null)
            return new DownloadUrlOutcome.ProjectMissing();

        ProjectVersion? version;
        if (versionId is Guid id)
        {
            version = await _versions.FindAsync(projectId, id, cancellationToken);
        }
        else if (project.CurrentRevision <= 0)
        {
            version = null;
        }
        else
        {
            version = await _versions.FindByNumberAsync(projectId, project.CurrentRevision, cancellationToken);
        }

        if (version is null)
            return new DownloadUrlOutcome.VersionMissing();

        await ReadVerifiedAsync(version, cancellationToken);
        return new DownloadUrlOutcome.Ready(_storage.PresignGet(version.ObjectKey));
    }

    private async Task<byte[]> ReadVerifiedAsync(ProjectVersion version, CancellationToken cancellationToken)
    {
        byte[] bytes;
        try
        {
            bytes = await _storage.ReadAsync(version.ObjectKey, cancellationToken);
        }
        catch (ObjectNotFoundException)
        {
            throw new ProjectRuleException("The saved file is missing.");
        }

        var checksum = Checksums.Sha256Hex(bytes);
        if (!FixedEquals(checksum, version.Checksum))
            throw new ProjectRuleException("The saved file does not match its checksum.");

        return bytes;
    }

    private static bool FixedEquals(string left, string right)
    {
        var leftBytes = Encoding.ASCII.GetBytes(left);
        var rightBytes = Encoding.ASCII.GetBytes(right);
        return leftBytes.Length == rightBytes.Length && CryptographicOperations.FixedTimeEquals(leftBytes, rightBytes);
    }
}
