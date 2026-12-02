using MiniCAD.Domain.Entities;

namespace MiniCAD.Api.Auth;

public sealed class CurrentUser
{
    public User? User { get; set; }

    public User Require()
    {
        return User ?? throw new InvalidOperationException("The current user has not been loaded.");
    }
}
