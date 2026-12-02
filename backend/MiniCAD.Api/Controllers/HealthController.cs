using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MiniCAD.Api.Controllers;

[AllowAnonymous]
[Route("/health")]
public sealed class HealthController : MiniCadController
{
    /// <summary>Reports that the API process is running. Authentication is not required.</summary>
    [HttpGet]
    [ProducesResponseType(typeof(HealthResponse), StatusCodes.Status200OK)]
    public ActionResult<HealthResponse> Get()
    {
        return Ok(new HealthResponse("ok"));
    }
}

public sealed record HealthResponse(string Status);
