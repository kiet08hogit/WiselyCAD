using System.Diagnostics;

namespace MiniCAD.Tests;

public sealed class DockerFactAttribute : FactAttribute
{
    public DockerFactAttribute()
    {
        if (!DockerProbe.IsAvailable)
            Skip = "Docker is unavailable; integration tests were not run.";
    }
}

public static class DockerProbe
{
    private static readonly Lazy<bool> Available = new(Detect);

    public static bool IsAvailable => Available.Value;

    private static bool Detect()
    {
        var deadline = DateTime.UtcNow.AddSeconds(60);
        do
        {
            if (DockerInfoSucceeds())
                return true;

            Thread.Sleep(TimeSpan.FromSeconds(2));
        }
        while (DateTime.UtcNow < deadline);

        return false;
    }

    private static bool DockerInfoSucceeds()
    {
        try
        {
            using var process = new Process();
            process.StartInfo = new ProcessStartInfo
            {
                FileName = "docker",
                Arguments = "info",
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
            };
            if (!process.Start())
                return false;

            if (!process.WaitForExit(10000))
            {
                process.Kill(entireProcessTree: true);
                return false;
            }

            return process.ExitCode == 0;
        }
        catch
        {
            return false;
        }
    }
}
