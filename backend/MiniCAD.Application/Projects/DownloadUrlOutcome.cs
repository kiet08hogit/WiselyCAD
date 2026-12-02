using MiniCAD.Domain.Storage;

namespace MiniCAD.Application.Projects;

public abstract record DownloadUrlOutcome
{
    private DownloadUrlOutcome()
    {
    }

    public sealed record Ready(PresignedUrl Url) : DownloadUrlOutcome;

    public sealed record ProjectMissing : DownloadUrlOutcome;

    public sealed record VersionMissing : DownloadUrlOutcome;
}
