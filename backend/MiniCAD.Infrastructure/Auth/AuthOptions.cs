namespace MiniCAD.Infrastructure.Auth;

public sealed class AuthOptions
{
    public const string SectionName = "Auth";

    public string Issuer { get; set; } = "minicad-dev";

    public string Audience { get; set; } = "minicad";

    public string? SigningKey { get; set; }

    public bool AllowDevSession { get; set; }

    public string? ClerkAuthority { get; set; }

    public string? ClerkAudience { get; set; }
}
