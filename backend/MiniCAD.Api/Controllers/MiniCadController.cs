using Microsoft.AspNetCore.Mvc;

namespace MiniCAD.Api.Controllers;

[ApiController]
public abstract class MiniCadController : ControllerBase
{
    protected ActionResult ProjectNotFound()
    {
        return Problem(title: "Project not found.", statusCode: StatusCodes.Status404NotFound);
    }

    protected ActionResult VersionNotFound()
    {
        return Problem(title: "Version not found.", statusCode: StatusCodes.Status404NotFound);
    }

    protected ActionResult UnauthorizedProblem(string detail)
    {
        return Problem(title: "Unauthorized", detail: detail, statusCode: StatusCodes.Status401Unauthorized);
    }
}
