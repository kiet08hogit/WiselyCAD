using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MiniCAD.Api.Auth;
using MiniCAD.Api.Contracts;
using MiniCAD.Application.Projects;
using MiniCAD.Domain.Rules;

namespace MiniCAD.Api.Controllers;

[Authorize]
[Route("/api/projects")]
public sealed class ProjectsController : MiniCadController
{
    private readonly IProjectUseCases _projects;
    private readonly CurrentUser _current;

    public ProjectsController(IProjectUseCases projects, CurrentUser current)
    {
        _projects = projects;
        _current = current;
    }

    /// <summary>Lists projects owned by the caller.</summary>
    [HttpGet]
    [ProducesResponseType(typeof(IReadOnlyList<ProjectResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<IReadOnlyList<ProjectResponse>>> List(CancellationToken cancellationToken)
    {
        var projects = await _projects.ListAsync(_current.Require(), cancellationToken);
        return Ok(projects.Select(ProjectResponse.From).ToList());
    }

    /// <summary>Creates a project for the caller.</summary>
    [HttpPost]
    [ProducesResponseType(typeof(ProjectResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<ProjectResponse>> Create(CreateProjectRequest request, CancellationToken cancellationToken)
    {
        var project = await _projects.CreateAsync(_current.Require(), request.Name, cancellationToken);
        return CreatedAtAction(nameof(Get), new { id = project.Id }, ProjectResponse.From(project));
    }

    /// <summary>Gets one project owned by the caller.</summary>
    [HttpGet("{id:guid}")]
    [ProducesResponseType(typeof(ProjectResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ProjectResponse>> Get(Guid id, CancellationToken cancellationToken)
    {
        var project = await _projects.GetAsync(_current.Require(), id, cancellationToken);
        return project is null ? ProjectNotFound() : Ok(ProjectResponse.From(project));
    }

    /// <summary>Renames a project owned by the caller.</summary>
    [HttpPatch("{id:guid}")]
    [ProducesResponseType(typeof(ProjectResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ProjectResponse>> Rename(Guid id, RenameProjectRequest request, CancellationToken cancellationToken)
    {
        var project = await _projects.RenameAsync(_current.Require(), id, request.Name, cancellationToken);
        return project is null ? ProjectNotFound() : Ok(ProjectResponse.From(project));
    }

    /// <summary>Deletes a project owned by the caller. Version rows are removed with the project.</summary>
    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken cancellationToken)
    {
        var deleted = await _projects.DeleteAsync(_current.Require(), id, cancellationToken);
        return deleted ? NoContent() : ProjectNotFound();
    }

    /// <summary>Stores the raw JSON body as the next immutable version.</summary>
    [HttpPost("{id:guid}/save")]
    [ProducesResponseType(typeof(ProjectVersionResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ProjectVersionResponse>> Save(Guid id, CancellationToken cancellationToken)
    {
        var body = await ReadBodyAsync(Request, cancellationToken);
        var version = await _projects.SaveAsync(_current.Require(), id, body, cancellationToken);
        return version is null
            ? ProjectNotFound()
            : Created($"/api/projects/{id}/versions/{version.Id}", ProjectVersionResponse.From(version));
    }

    /// <summary>Lists immutable versions of a project owned by the caller.</summary>
    [HttpGet("{id:guid}/versions")]
    [ProducesResponseType(typeof(IReadOnlyList<ProjectVersionResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<IReadOnlyList<ProjectVersionResponse>>> Versions(Guid id, CancellationToken cancellationToken)
    {
        var versions = await _projects.ListVersionsAsync(_current.Require(), id, cancellationToken);
        return versions is null
            ? ProjectNotFound()
            : Ok(versions.Select(ProjectVersionResponse.From).ToList());
    }

    /// <summary>Copies a version's bytes into a new immutable version and points the project at it.</summary>
    [HttpPost("{id:guid}/versions/{versionId:guid}/restore")]
    [ProducesResponseType(typeof(ProjectVersionResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ProjectVersionResponse>> Restore(Guid id, Guid versionId, CancellationToken cancellationToken)
    {
        var result = await _projects.RestoreAsync(_current.Require(), id, versionId, cancellationToken);
        return result switch
        {
            RestoreOutcome.Created created => Created(
                $"/api/projects/{id}/versions/{created.Version.Id}",
                ProjectVersionResponse.From(created.Version)),
            RestoreOutcome.ProjectMissing => ProjectNotFound(),
            RestoreOutcome.VersionMissing => VersionNotFound(),
            _ => throw new InvalidOperationException("Unexpected restore result."),
        };
    }

    /// <summary>Returns a presigned PUT URL and object key for a direct upload.</summary>
    [HttpPost("{id:guid}/upload-url")]
    [ProducesResponseType(typeof(PresignedUrlResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<PresignedUrlResponse>> UploadUrl(Guid id, CancellationToken cancellationToken)
    {
        var url = await _projects.CreateUploadUrlAsync(_current.Require(), id, cancellationToken);
        return url is null ? ProjectNotFound() : Ok(PresignedUrlResponse.From(url));
    }

    /// <summary>Returns a presigned GET URL for a version, or the current version when versionId is omitted.</summary>
    [HttpGet("{id:guid}/download-url")]
    [ProducesResponseType(typeof(PresignedUrlResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<PresignedUrlResponse>> DownloadUrl(Guid id, [FromQuery] Guid? versionId, CancellationToken cancellationToken)
    {
        var result = await _projects.CreateDownloadUrlAsync(_current.Require(), id, versionId, cancellationToken);
        return result switch
        {
            DownloadUrlOutcome.Ready ready => Ok(PresignedUrlResponse.From(ready.Url)),
            DownloadUrlOutcome.ProjectMissing => ProjectNotFound(),
            DownloadUrlOutcome.VersionMissing => VersionNotFound(),
            _ => throw new InvalidOperationException("Unexpected download result."),
        };
    }

    private static async Task<byte[]> ReadBodyAsync(HttpRequest request, CancellationToken cancellationToken)
    {
        if (request.ContentLength is long declared && declared > ProjectRules.MaxBodyBytes)
            throw new ProjectRuleException($"Save body must be at most {ProjectRules.MaxBodyBytes} bytes.");

        using var buffer = new MemoryStream();
        var chunk = new byte[81920];
        while (true)
        {
            var read = await request.Body.ReadAsync(chunk, cancellationToken);
            if (read == 0)
                break;
            if (buffer.Length + read > ProjectRules.MaxBodyBytes)
                throw new ProjectRuleException($"Save body must be at most {ProjectRules.MaxBodyBytes} bytes.");
            buffer.Write(chunk, 0, read);
        }

        return buffer.ToArray();
    }
}
