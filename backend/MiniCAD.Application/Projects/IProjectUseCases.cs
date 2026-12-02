using MiniCAD.Domain.Entities;
using MiniCAD.Domain.Storage;

namespace MiniCAD.Application.Projects;

public interface IProjectUseCases
{
    Task<IReadOnlyList<Project>> ListAsync(User owner, CancellationToken cancellationToken);

    Task<Project> CreateAsync(User owner, string? name, CancellationToken cancellationToken);

    Task<Project?> GetAsync(User owner, Guid projectId, CancellationToken cancellationToken);

    Task<Project?> RenameAsync(User owner, Guid projectId, string? name, CancellationToken cancellationToken);

    Task<bool> DeleteAsync(User owner, Guid projectId, CancellationToken cancellationToken);

    Task<ProjectVersion?> SaveAsync(User owner, Guid projectId, ReadOnlyMemory<byte> body, CancellationToken cancellationToken);

    Task<IReadOnlyList<ProjectVersion>?> ListVersionsAsync(User owner, Guid projectId, CancellationToken cancellationToken);

    Task<RestoreOutcome> RestoreAsync(User owner, Guid projectId, Guid versionId, CancellationToken cancellationToken);

    Task<PresignedUrl?> CreateUploadUrlAsync(User owner, Guid projectId, CancellationToken cancellationToken);

    Task<DownloadUrlOutcome> CreateDownloadUrlAsync(User owner, Guid projectId, Guid? versionId, CancellationToken cancellationToken);
}
