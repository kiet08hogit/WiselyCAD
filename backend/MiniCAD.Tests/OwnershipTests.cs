using MiniCAD.Domain.Access;
using MiniCAD.Domain.Entities;

namespace MiniCAD.Tests;

public sealed class OwnershipTests
{
    [Fact]
    public void MissingProjectIsHidden()
    {
        Assert.False(ProjectAccess.CanView(null, Guid.NewGuid()));
    }

    [Fact]
    public void OwnerCanViewProject()
    {
        var ownerId = Guid.NewGuid();
        var project = new Project
        {
            Id = Guid.NewGuid(),
            OwnerId = ownerId,
            Name = "Bracket",
        };

        Assert.True(ProjectAccess.CanView(project, ownerId));
    }

    [Fact]
    public void OtherUserCannotViewProject()
    {
        var project = new Project
        {
            Id = Guid.NewGuid(),
            OwnerId = Guid.NewGuid(),
            Name = "Bracket",
        };

        Assert.False(ProjectAccess.CanView(project, Guid.NewGuid()));
    }
}
