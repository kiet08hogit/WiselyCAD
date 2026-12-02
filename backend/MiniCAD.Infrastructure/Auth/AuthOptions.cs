namespace MiniCAD.Infrastructure.Auth;

public sealed class AuthOptions
{
    public const string SectionName = "Auth";

    public string Issuer { get; set; } = "minicad-dev";

    public string Audience { get; set; } = "minicad";

    public string? SigningKey { get; set; }
}
