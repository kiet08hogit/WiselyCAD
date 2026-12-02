using MiniCAD.Domain.Entities;

namespace MiniCAD.Domain.Repositories;

public interface IProjectRepository
{
    Task<IReadOnlyList<Project>> ListByOwnerAsync(Guid ownerId, CancellationToken cancellationToken);

    Task<Project?> FindOwnedAsync(Guid projectId, Guid ownerId, CancellationToken cancellationToken);

    Task AddAsync(Project project, CancellationToken cancellationToken);

    Task SaveChangesAsync(CancellationToken cancellationToken);

    Task<bool> DeleteOwnedAsync(Guid projectId, Guid ownerId, CancellationToken cancellationToken);

    Task<ProjectVersion?> AppendVersionAsync(
        Guid projectId,
        Guid ownerId,
        string objectKey,
        string checksum,
        CancellationToken cancellationToken);
}
