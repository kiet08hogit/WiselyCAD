using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using MiniCAD.Domain.Rules;
using MiniCAD.Domain.Storage;
using MiniCAD.Infrastructure.Persistence;

namespace MiniCAD.Tests;

[Collection("minicad-api")]
public sealed class ProjectApiTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly MiniCadApiFactory _factory;

    public ProjectApiTests(MiniCadApiFactory factory)
    {
        _factory = factory;
    }

    [DockerFact]
    public async Task HealthDoesNotRequireAuth()
    {
        using var client = _factory.CreateClient();
        var response = await client.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<HealthBody>(Json);
        Assert.Equal("ok", body?.Status);
    }

    [DockerFact]
    public async Task MissingTokenGets401()
    {
        using var client = _factory.CreateClient();
        var response = await client.GetAsync("/api/projects");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "not-a-token");
        var invalid = await client.GetAsync("/api/projects");
        Assert.Equal(HttpStatusCode.Unauthorized, invalid.StatusCode);
    }

    [DockerFact]
    public async Task CreateListRenameAndDeleteProject()
    {
        using var client = ClientFor(NewSubject());
        var created = await client.PostAsJsonAsync("/api/projects", new { name = "  Bracket  " });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var project = await ReadAsync<ProjectBody>(created);
        Assert.Equal("Bracket", project.Name);
        Assert.Equal(0, project.CurrentRevision);

        var listed = await client.GetFromJsonAsync<List<ProjectBody>>("/api/projects", Json);
        Assert.Contains(listed!, item => item.Id == project.Id && item.Name == "Bracket");

        var renamed = await client.PatchAsJsonAsync($"/api/projects/{project.Id}", new { name = "Bracket v2" });
        Assert.Equal(HttpStatusCode.OK, renamed.StatusCode);
        Assert.Equal("Bracket v2", (await ReadAsync<ProjectBody>(renamed)).Name);

        var fetched = await client.GetFromJsonAsync<ProjectBody>($"/api/projects/{project.Id}", Json);
        Assert.Equal("Bracket v2", fetched!.Name);

        var deleted = await client.DeleteAsync($"/api/projects/{project.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);

        var missing = await client.GetAsync($"/api/projects/{project.Id}");
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);

        var after = await client.GetFromJsonAsync<List<ProjectBody>>("/api/projects", Json);
        Assert.DoesNotContain(after!, item => item.Id == project.Id);
    }

    [DockerFact]
    public async Task SaveThenDownloadReturnsTheSameBytes()
    {
        using var client = ClientFor(NewSubject());
        var project = await CreateProjectAsync(client, "Plate");
        var payload = """{"solids":[{"id":"plate","kind":"box"}]}"""u8.ToArray();

        var saved = await SaveAsync(client, project.Id, payload);
        Assert.Equal(Checksums.Sha256Hex(payload), saved.Checksum);
        Assert.Equal(1, saved.VersionNumber);

        var current = await client.GetFromJsonAsync<ProjectBody>($"/api/projects/{project.Id}", Json);
        Assert.Equal(1, current!.CurrentRevision);

        var download = await client.GetFromJsonAsync<UrlBody>($"/api/projects/{project.Id}/download-url", Json);
        var bytes = await client.GetByteArrayAsync(download!.Url);
        Assert.Equal(payload, bytes);
        Assert.Equal(saved.ObjectKey, download.ObjectKey);
    }

    [DockerFact]
    public async Task RestoreAppendsAVersionAndDoesNotMutateTheOldOne()
    {
        using var client = ClientFor(NewSubject());
        var project = await CreateProjectAsync(client, "History");
        var first = """{"revision":1}"""u8.ToArray();
        var second = """{"revision":2}"""u8.ToArray();
        var v1 = await SaveAsync(client, project.Id, first);
        var v2 = await SaveAsync(client, project.Id, second);

        var restore = await client.PostAsync($"/api/projects/{project.Id}/versions/{v1.Id}/restore", content: null);
        Assert.Equal(HttpStatusCode.Created, restore.StatusCode);
        var v3 = await ReadAsync<VersionBody>(restore);

        var versions = await client.GetFromJsonAsync<List<VersionBody>>($"/api/projects/{project.Id}/versions", Json);
        Assert.NotNull(versions);
        Assert.Equal(3, versions.Count);
        Assert.Equal([1, 2, 3], versions.Select(version => version.VersionNumber).ToArray());

        var original = versions.Single(version => version.Id == v1.Id);
        Assert.Equal(v1.VersionNumber, original.VersionNumber);
        Assert.Equal(v1.Checksum, original.Checksum);
        Assert.Equal(v1.ObjectKey, original.ObjectKey);
        Assert.True((v1.CreatedAt - original.CreatedAt).Duration() < TimeSpan.FromMilliseconds(1));
        Assert.Equal(v1.Checksum, v3.Checksum);
        Assert.NotEqual(v1.Id, v3.Id);
        Assert.NotEqual(v1.ObjectKey, v3.ObjectKey);
        Assert.True(v3.VersionNumber > v2.VersionNumber);

        var current = await client.GetFromJsonAsync<ProjectBody>($"/api/projects/{project.Id}", Json);
        Assert.Equal(v3.VersionNumber, current!.CurrentRevision);

        var currentUrl = await client.GetFromJsonAsync<UrlBody>($"/api/projects/{project.Id}/download-url", Json);
        Assert.Equal(first, await client.GetByteArrayAsync(currentUrl!.Url));

        var oldUrl = await client.GetFromJsonAsync<UrlBody>($"/api/projects/{project.Id}/download-url?versionId={v1.Id}", Json);
        Assert.Equal(v1.ObjectKey, oldUrl!.ObjectKey);
        Assert.Equal(first, await client.GetByteArrayAsync(oldUrl.Url));

        var secondUrl = await client.GetFromJsonAsync<UrlBody>($"/api/projects/{project.Id}/download-url?versionId={v2.Id}", Json);
        Assert.Equal(second, await client.GetByteArrayAsync(secondUrl!.Url));
    }

    [DockerFact]
    public async Task CorruptOrMissingFileIsRejected()
    {
        using var client = ClientFor(NewSubject());
        var project = await CreateProjectAsync(client, "Corrupt");
        var saved = await SaveAsync(client, project.Id, """{"revision":1}"""u8.ToArray());
        var path = Path.Combine(_factory.StorageRoot, saved.ObjectKey.Replace('/', Path.DirectorySeparatorChar));

        await File.WriteAllBytesAsync(path, """{"revision":"tampered"}"""u8.ToArray());
        var restore = await client.PostAsync($"/api/projects/{project.Id}/versions/{saved.Id}/restore", content: null);
        Assert.Equal(HttpStatusCode.BadRequest, restore.StatusCode);
        Assert.Equal("The saved file does not match its checksum.", await ProblemTitleAsync(restore));

        var download = await client.GetAsync($"/api/projects/{project.Id}/download-url");
        Assert.Equal(HttpStatusCode.BadRequest, download.StatusCode);
        Assert.Equal("The saved file does not match its checksum.", await ProblemTitleAsync(download));

        File.Delete(path);
        var missing = await client.GetAsync($"/api/projects/{project.Id}/download-url");
        Assert.Equal(HttpStatusCode.BadRequest, missing.StatusCode);
        Assert.Equal("The saved file is missing.", await ProblemTitleAsync(missing));

        var versions = await client.GetFromJsonAsync<List<VersionBody>>($"/api/projects/{project.Id}/versions", Json);
        Assert.Single(versions!);
    }

    [DockerFact]
    public async Task ParallelSavesKeepBothVersions()
    {
        using var client = ClientFor(NewSubject());
        var project = await CreateProjectAsync(client, "Parallel");
        var first = """{"side":"a"}"""u8.ToArray();
        var second = """{"side":"b"}"""u8.ToArray();

        var saves = await Task.WhenAll(
            SaveRawAsync(client, project.Id, first),
            SaveRawAsync(client, project.Id, second));
        Assert.All(saves, response => Assert.Equal(HttpStatusCode.Created, response.StatusCode));

        var versions = await Task.WhenAll(saves.Select(ReadAsync<VersionBody>));
        Assert.Equal([1, 2], versions.Select(version => version.VersionNumber).Order().ToArray());

        var downloaded = new List<byte[]>();
        foreach (var version in versions)
        {
            var url = await client.GetFromJsonAsync<UrlBody>($"/api/projects/{project.Id}/download-url?versionId={version.Id}", Json);
            downloaded.Add(await client.GetByteArrayAsync(url!.Url));
        }

        Assert.Contains(downloaded, bytes => bytes.AsSpan().SequenceEqual(first));
        Assert.Contains(downloaded, bytes => bytes.AsSpan().SequenceEqual(second));
    }

    [DockerFact]
    public async Task SecondUserGets404ForTheFirstUsersProject()
    {
        using var owner = ClientFor("owner-" + Guid.NewGuid().ToString("N"));
        using var other = ClientFor("other-" + Guid.NewGuid().ToString("N"));
        var project = await CreateProjectAsync(owner, "Secret");
        var payload = """{"hidden":true}"""u8.ToArray();
        var version = await SaveAsync(owner, project.Id, payload);

        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/api/projects/{project.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PatchAsJsonAsync($"/api/projects/{project.Id}", new { name = "Stolen" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.DeleteAsync($"/api/projects/{project.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await SaveRawAsync(other, project.Id, payload)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/api/projects/{project.Id}/versions")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsync($"/api/projects/{project.Id}/versions/{version.Id}/restore", content: null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsync($"/api/projects/{project.Id}/upload-url", content: null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/api/projects/{project.Id}/download-url")).StatusCode);

        var visible = await other.GetFromJsonAsync<List<ProjectBody>>("/api/projects", Json);
        Assert.DoesNotContain(visible!, item => item.Id == project.Id);

        var stillThere = await owner.GetAsync($"/api/projects/{project.Id}");
        Assert.Equal(HttpStatusCode.OK, stillThere.StatusCode);
    }

    [DockerFact]
    public async Task EmptyNameAndEmptySaveAreRejected()
    {
        using var client = ClientFor(NewSubject());
        var emptyName = await client.PostAsJsonAsync("/api/projects", new { name = " " });
        Assert.Equal(HttpStatusCode.BadRequest, emptyName.StatusCode);

        var project = await CreateProjectAsync(client, "Named");
        var emptySave = await SaveRawAsync(client, project.Id, []);
        Assert.Equal(HttpStatusCode.BadRequest, emptySave.StatusCode);
        var invalidSave = await SaveRawAsync(client, project.Id, "nope"u8.ToArray());
        Assert.Equal(HttpStatusCode.BadRequest, invalidSave.StatusCode);
    }

    [DockerFact]
    public async Task StoredVersionsCannotBeModifiedOrDeleted()
    {
        using var client = ClientFor(NewSubject());
        var project = await CreateProjectAsync(client, "Immutable");
        var saved = await SaveAsync(client, project.Id, """{"version":1}"""u8.ToArray());

        await using var scope = _factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var version = await db.ProjectVersions.SingleAsync(item => item.Id == saved.Id);
        version.Checksum = new string('a', 64);
        var modified = await Assert.ThrowsAsync<InvalidOperationException>(() => db.SaveChangesAsync());
        Assert.Equal("Project versions are immutable.", modified.Message);

        db.ChangeTracker.Clear();
        version = await db.ProjectVersions.SingleAsync(item => item.Id == saved.Id);
        db.ProjectVersions.Remove(version);
        var deleted = await Assert.ThrowsAsync<InvalidOperationException>(() => db.SaveChangesAsync());
        Assert.Equal("Project versions cannot be deleted.", deleted.Message);
    }

    [DockerFact]
    public async Task PresignedPutWritesBytesAndRejectsABadSignature()
    {
        using var client = ClientFor(NewSubject());
        var project = await CreateProjectAsync(client, "Upload");
        var upload = await client.PostAsync($"/api/projects/{project.Id}/upload-url", content: null);
        Assert.Equal(HttpStatusCode.OK, upload.StatusCode);
        var presigned = await ReadAsync<UrlBody>(upload);
        var payload = """{"direct":true}"""u8.ToArray();

        using var content = new ByteArrayContent(payload);
        var put = await client.PutAsync(presigned.Url, content);
        Assert.Equal(HttpStatusCode.NoContent, put.StatusCode);

        var storedPath = Path.Combine(_factory.StorageRoot, presigned.ObjectKey.Replace('/', Path.DirectorySeparatorChar));
        Assert.Equal(payload, await File.ReadAllBytesAsync(storedPath));

        var tampered = presigned.Url.Replace("signature=", "signature=00", StringComparison.Ordinal);
        var rejected = await client.PutAsync(tampered, new ByteArrayContent(payload));
        Assert.Equal(HttpStatusCode.Unauthorized, rejected.StatusCode);

        var wrongMethod = await client.GetAsync(presigned.Url);
        Assert.Equal(HttpStatusCode.Unauthorized, wrongMethod.StatusCode);

        var oversized = await client.PutAsync(presigned.Url, new DeclaredLengthContent(ProjectRules.MaxBodyBytes + 1));
        Assert.Equal(HttpStatusCode.BadRequest, oversized.StatusCode);
    }

    private HttpClient ClientFor(string subject)
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", TestJwt.Issue(subject));
        return client;
    }

    private static string NewSubject()
    {
        return "user-" + Guid.NewGuid().ToString("N");
    }

    private static async Task<ProjectBody> CreateProjectAsync(HttpClient client, string name)
    {
        var response = await client.PostAsJsonAsync("/api/projects", new { name });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await ReadAsync<ProjectBody>(response);
    }

    private static async Task<VersionBody> SaveAsync(HttpClient client, Guid projectId, byte[] payload)
    {
        var response = await SaveRawAsync(client, projectId, payload);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await ReadAsync<VersionBody>(response);
    }

    private static async Task<HttpResponseMessage> SaveRawAsync(HttpClient client, Guid projectId, byte[] payload)
    {
        using var content = new ByteArrayContent(payload);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        return await client.PostAsync($"/api/projects/{projectId}/save", content);
    }

    private static async Task<string> ProblemTitleAsync(HttpResponseMessage response)
    {
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return document.RootElement.GetProperty("title").GetString()
            ?? throw new InvalidOperationException("Problem title was empty.");
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        var body = await response.Content.ReadFromJsonAsync<T>(Json);
        return body ?? throw new InvalidOperationException("Response body was empty.");
    }

    private sealed record HealthBody(string Status);

    private sealed record ProjectBody(Guid Id, string Name, int CurrentRevision, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt);

    private sealed record VersionBody(Guid Id, int VersionNumber, string ObjectKey, string Checksum, DateTimeOffset CreatedAt);

    private sealed record UrlBody(string Url, string ObjectKey, DateTimeOffset ExpiresAt);

    private sealed class DeclaredLengthContent : HttpContent
    {
        private readonly long _length;

        public DeclaredLengthContent(long length) => _length = length;

        protected override Task SerializeToStreamAsync(Stream stream, TransportContext? context) => Task.CompletedTask;

        protected override bool TryComputeLength(out long length)
        {
            length = _length;
            return true;
        }
    }
}

[CollectionDefinition("minicad-api")]
public sealed class MiniCadApiCollection : ICollectionFixture<MiniCadApiFactory>;
