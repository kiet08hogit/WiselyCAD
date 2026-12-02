using MiniCAD.Domain.Entities;

namespace MiniCAD.Domain.Access;

public static class ProjectAccess
{
    public static bool CanView(Project? project, Guid callerId)
    {
        return project is not null && project.OwnerId == callerId;
    }
}
