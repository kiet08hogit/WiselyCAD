using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc;
using Microsoft.IdentityModel.Tokens;
using MiniCAD.Infrastructure.Auth;

namespace MiniCAD.Api.Auth;

public static class AuthServiceCollectionExtensions
{
    public static IServiceCollection AddMiniCadAuth(this IServiceCollection services, IConfiguration configuration)
    {
        var auth = configuration.GetSection(AuthOptions.SectionName).Get<AuthOptions>() ?? new AuthOptions();
        if (string.IsNullOrWhiteSpace(auth.Issuer) || string.IsNullOrWhiteSpace(auth.Audience))
            throw new InvalidOperationException("Auth:Issuer and Auth:Audience are required.");

        if (string.IsNullOrWhiteSpace(auth.SigningKey) || auth.SigningKey.Length < 32)
            throw new InvalidOperationException("Auth:SigningKey must be at least 32 characters. The development default is in appsettings.Development.json.");

        var schemes = new List<string> { JwtBearerDefaults.AuthenticationScheme };
        var builder = services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options =>
            {
                options.MapInboundClaims = false;
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidIssuer = auth.Issuer,
                    ValidateAudience = true,
                    ValidAudience = auth.Audience,
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(auth.SigningKey)),
                    ValidateLifetime = true,
                    ClockSkew = TimeSpan.FromMinutes(1),
                    NameClaimType = "sub",
                };
                options.Events = UnauthorizedChallenge();
            });

        if (!string.IsNullOrWhiteSpace(auth.ClerkAuthority))
        {
            schemes.Add("Clerk");
            builder.AddJwtBearer("Clerk", options =>
            {
                options.Authority = auth.ClerkAuthority;
                options.RequireHttpsMetadata = auth.ClerkAuthority.StartsWith("https://", StringComparison.OrdinalIgnoreCase);
                options.Audience = auth.ClerkAudience;
                options.MapInboundClaims = false;
                options.TokenValidationParameters.NameClaimType = "sub";
                options.TokenValidationParameters.ValidateAudience = !string.IsNullOrWhiteSpace(auth.ClerkAudience);
                options.Events = UnauthorizedChallenge();
            });
        }

        services.AddAuthorization(options =>
        {
            options.DefaultPolicy = new Microsoft.AspNetCore.Authorization.AuthorizationPolicyBuilder(schemes.ToArray())
                .RequireAuthenticatedUser()
                .Build();
        });
        return services;
    }

    private static JwtBearerEvents UnauthorizedChallenge()
    {
        return new JwtBearerEvents
        {
            OnChallenge = async context =>
            {
                context.HandleResponse();
                if (context.Response.HasStarted)
                    return;

                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                await context.Response.WriteAsJsonAsync(new ProblemDetails
                {
                    Status = StatusCodes.Status401Unauthorized,
                    Title = "Unauthorized",
                    Detail = "A valid bearer token is required.",
                });
            },
        };
    }
}
