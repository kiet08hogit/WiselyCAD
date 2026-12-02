using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using MiniCAD.Infrastructure.Auth;

namespace MiniCAD.Api.Controllers;

[AllowAnonymous]
[Route("/api/dev/session")]
public sealed class DevSessionController : MiniCadController
{
    private readonly AuthOptions _auth;

    public DevSessionController(IOptions<AuthOptions> auth)
    {
        _auth = auth.Value;
    }

    /// <summary>Issues a development JWT for a stable external id. Disabled unless Auth:AllowDevSession is true.</summary>
    [HttpPost]
    [ProducesResponseType(typeof(DevSessionResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public ActionResult<DevSessionResponse> Create(DevSessionRequest request)
    {
        if (!_auth.AllowDevSession)
            return NotFound();

        if (string.IsNullOrWhiteSpace(request.ExternalId) || request.ExternalId.Length > 200)
            return Problem(title: "External id is required.", statusCode: StatusCodes.Status400BadRequest);

        if (string.IsNullOrWhiteSpace(_auth.SigningKey))
            return Problem(title: "Auth:SigningKey is required.", statusCode: StatusCodes.Status500InternalServerError);

        var credentials = new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_auth.SigningKey)),
            SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(
            issuer: _auth.Issuer,
            audience: _auth.Audience,
            claims: [new Claim("sub", request.ExternalId.Trim())],
            notBefore: DateTime.UtcNow.AddMinutes(-1),
            expires: DateTime.UtcNow.AddHours(12),
            signingCredentials: credentials);
        return Ok(new DevSessionResponse(new JwtSecurityTokenHandler().WriteToken(token)));
    }
}

public sealed record DevSessionRequest(string? ExternalId);

public sealed record DevSessionResponse(string Token);
