using MiniCAD.Domain.Entities;

namespace MiniCAD.Domain.Repositories;

public interface IUserRepository
{
    Task<User> GetOrCreateAsync(string externalId, CancellationToken cancellationToken);
}
