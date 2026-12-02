using MiniCAD.Domain.Entities;

namespace MiniCAD.Application.Projects;

public abstract record RestoreOutcome
{
    private RestoreOutcome()
    {
    }

    public sealed record Created(ProjectVersion Version) : RestoreOutcome;

    public sealed record ProjectMissing : RestoreOutcome;

    public sealed record VersionMissing : RestoreOutcome;
}
