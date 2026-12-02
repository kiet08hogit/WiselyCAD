using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using MiniCAD.Domain.Entities;
using MiniCAD.Domain.Repositories;
using Npgsql;

namespace MiniCAD.Infrastructure.Persistence;

public sealed class UserRepository : IUserRepository
{
    private readonly AppDbContext _db;
    private readonly TimeProvider _time;
    private readonly ILogger<UserRepository> _logger;

    public UserRepository(AppDbContext db, TimeProvider time, ILogger<UserRepository> logger)
    {
        _db = db;
        _time = time;
        _logger = logger;
    }

    public async Task<User> GetOrCreateAsync(string externalId, CancellationToken cancellationToken)
    {
        var existing = await _db.Users.FirstOrDefaultAsync(user => user.ExternalId == externalId, cancellationToken);
        if (existing is not null)
            return existing;

        var user = new User
        {
            Id = Guid.NewGuid(),
            ExternalId = externalId,
            CreatedAt = _time.GetUtcNow(),
        };
        _db.Users.Add(user);
        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            _db.Entry(user).State = EntityState.Detached;
            return await _db.Users.FirstAsync(item => item.ExternalId == externalId, cancellationToken);
        }

        _logger.LogInformation("Created user {UserId} for external id {ExternalId}", user.Id, externalId);
        return user;
    }

    private static bool IsUniqueViolation(DbUpdateException exception)
    {
        return exception.InnerException is PostgresException postgres
            && postgres.SqlState == PostgresErrorCodes.UniqueViolation;
    }
}
