using MiniCAD.Domain.Entities;

namespace MiniCAD.Domain.Repositories;

public interface IProjectVersionRepository
{
    Task<IReadOnlyList<ProjectVersion>> ListByProjectAsync(Guid projectId, CancellationToken cancellationToken);

    Task<ProjectVersion?> FindAsync(Guid projectId, Guid versionId, CancellationToken cancellationToken);

    Task<ProjectVersion?> FindByNumberAsync(Guid projectId, int versionNumber, CancellationToken cancellationToken);
}
