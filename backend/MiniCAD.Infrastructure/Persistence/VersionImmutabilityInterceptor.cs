using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using MiniCAD.Domain.Entities;

namespace MiniCAD.Infrastructure.Persistence;

public sealed class VersionImmutabilityInterceptor : SaveChangesInterceptor
{
    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        RejectVersionMutation(eventData.Context);
        return base.SavingChanges(eventData, result);
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData,
        InterceptionResult<int> result,
        CancellationToken cancellationToken = default)
    {
        RejectVersionMutation(eventData.Context);
        return base.SavingChangesAsync(eventData, result, cancellationToken);
    }

    private static void RejectVersionMutation(DbContext? context)
    {
        if (context is null)
            return;

        foreach (var entry in context.ChangeTracker.Entries<ProjectVersion>())
        {
            if (entry.State == EntityState.Modified)
                throw new InvalidOperationException("Project versions are immutable.");

            if (entry.State != EntityState.Deleted)
                continue;

            var projectDeleted = context.ChangeTracker.Entries<Project>().Any(project =>
                project.State == EntityState.Deleted && project.Entity.Id == entry.Entity.ProjectId);
            if (!projectDeleted)
                throw new InvalidOperationException("Project versions cannot be deleted.");
        }
    }
}
