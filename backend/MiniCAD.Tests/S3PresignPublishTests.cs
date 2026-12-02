using MiniCAD.Infrastructure.Storage;

namespace MiniCAD.Tests;

public sealed class S3PresignPublishTests
{
    [Fact]
    public void PublicUrlKeepsTheSignatureBytes()
    {
        var signed = "http://minio:9000/minicad/projects/a/b?AWSAccessKeyId=minicad&Expires=1&Signature=abc+def/ghi=";

        var published = S3ObjectStorage.PublishUrl(signed, "http://127.0.0.1:9000");

        Assert.Equal(
            "http://127.0.0.1:9000/minicad/projects/a/b?AWSAccessKeyId=minicad&Expires=1&Signature=abc+def/ghi=",
            published);
    }

    [Fact]
    public void MissingPublicUrlLeavesTheLinkAlone()
    {
        var signed = "http://127.0.0.1:9000/minicad/key?Signature=abc+def/ghi=";

        Assert.Equal(signed, S3ObjectStorage.PublishUrl(signed, null));
        Assert.Equal(signed, S3ObjectStorage.PublishUrl(signed, " "));
    }
}
