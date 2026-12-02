using Microsoft.EntityFrameworkCore;
using MiniCAD.Domain.Entities;
using MiniCAD.Domain.Repositories;

namespace MiniCAD.Infrastructure.Persistence;

public sealed class ProjectVersionRepository : IProjectVersionRepository
{
    private readonly AppDbContext _db;

    public ProjectVersionRepository(AppDbContext db)
    {
        _db = db;
    }

    public async Task<IReadOnlyList<ProjectVersion>> ListByProjectAsync(Guid projectId, CancellationToken cancellationToken)
    {
        return await _db.ProjectVersions
            .Where(version => version.ProjectId == projectId)
            .OrderBy(version => version.VersionNumber)
            .ToListAsync(cancellationToken);
    }

    public Task<ProjectVersion?> FindAsync(Guid projectId, Guid versionId, CancellationToken cancellationToken)
    {
        return _db.ProjectVersions.FirstOrDefaultAsync(
            version => version.ProjectId == projectId && version.Id == versionId,
            cancellationToken);
    }

    public Task<ProjectVersion?> FindByNumberAsync(Guid projectId, int versionNumber, CancellationToken cancellationToken)
    {
        return _db.ProjectVersions.FirstOrDefaultAsync(
            version => version.ProjectId == projectId && version.VersionNumber == versionNumber,
            cancellationToken);
    }
}
