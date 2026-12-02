using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using MiniCAD.Domain.Access;
using MiniCAD.Domain.Entities;
using MiniCAD.Domain.Repositories;

namespace MiniCAD.Infrastructure.Persistence;

public sealed class ProjectRepository : IProjectRepository
{
    private readonly AppDbContext _db;
    private readonly TimeProvider _time;

    public ProjectRepository(AppDbContext db, TimeProvider time)
    {
        _db = db;
        _time = time;
    }

    public async Task<IReadOnlyList<Project>> ListByOwnerAsync(Guid ownerId, CancellationToken cancellationToken)
    {
        return await _db.Projects
            .Where(project => project.OwnerId == ownerId)
            .OrderByDescending(project => project.UpdatedAt)
            .ThenBy(project => project.Name)
            .ToListAsync(cancellationToken);
    }

    public async Task<Project?> FindOwnedAsync(Guid projectId, Guid ownerId, CancellationToken cancellationToken)
    {
        var project = await _db.Projects.FirstOrDefaultAsync(
            item => item.Id == projectId && item.OwnerId == ownerId,
            cancellationToken);
        if (project is null || !ProjectAccess.CanView(project, ownerId))
            return null;

        return project;
    }

    public async Task AddAsync(Project project, CancellationToken cancellationToken)
    {
        _db.Projects.Add(project);
        await _db.SaveChangesAsync(cancellationToken);
    }

    public Task SaveChangesAsync(CancellationToken cancellationToken)
    {
        return _db.SaveChangesAsync(cancellationToken);
    }

    public async Task<bool> DeleteOwnedAsync(Guid projectId, Guid ownerId, CancellationToken cancellationToken)
    {
        var project = await _db.Projects.FirstOrDefaultAsync(
            item => item.Id == projectId && item.OwnerId == ownerId,
            cancellationToken);
        if (project is null || !ProjectAccess.CanView(project, ownerId))
            return false;

        _db.Projects.Remove(project);
        await _db.SaveChangesAsync(cancellationToken);
        return true;
    }

    public async Task<ProjectVersion?> AppendVersionAsync(
        Guid projectId,
        Guid ownerId,
        string objectKey,
        string checksum,
        CancellationToken cancellationToken)
    {
        await using var transaction = await _db.Database.BeginTransactionAsync(cancellationToken);
        await LockProjectAsync(projectId, cancellationToken);

        var project = await _db.Projects.FirstOrDefaultAsync(
            item => item.Id == projectId && item.OwnerId == ownerId,
            cancellationToken);
        if (project is null || !ProjectAccess.CanView(project, ownerId))
        {
            await transaction.RollbackAsync(cancellationToken);
            return null;
        }

        var max = await _db.ProjectVersions
            .Where(version => version.ProjectId == projectId)
            .MaxAsync(version => (int?)version.VersionNumber, cancellationToken) ?? 0;

        var now = _time.GetUtcNow();
        var version = new ProjectVersion
        {
            Id = Guid.NewGuid(),
            ProjectId = projectId,
            VersionNumber = max + 1,
            ObjectKey = objectKey,
            Checksum = checksum,
            CreatedAt = now,
        };

        _db.ProjectVersions.Add(version);
        project.CurrentRevision = version.VersionNumber;
        project.UpdatedAt = now;
        await _db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return version;
    }

    private async Task LockProjectAsync(Guid projectId, CancellationToken cancellationToken)
    {
        var connection = _db.Database.GetDbConnection();
        if (connection.State != ConnectionState.Open)
            await connection.OpenAsync(cancellationToken);

        await using var command = connection.CreateCommand();
        command.Transaction = _db.Database.CurrentTransaction?.GetDbTransaction()
            ?? throw new InvalidOperationException("A project version lock requires a transaction.");
        command.CommandText = "SELECT pg_advisory_xact_lock(hashtextextended(@id, 0));";
        var parameter = command.CreateParameter();
        parameter.ParameterName = "id";
        parameter.Value = projectId.ToString("D");
        command.Parameters.Add(parameter);
        await command.ExecuteScalarAsync(cancellationToken);
    }
}
