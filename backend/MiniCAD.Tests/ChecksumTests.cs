using System.Text;
using MiniCAD.Domain.Rules;
using MiniCAD.Domain.Storage;

namespace MiniCAD.Tests;

public sealed class ChecksumTests
{
    [Fact]
    public void Sha256HexMatchesKnownDigests()
    {
        Assert.Equal(
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            Checksums.Sha256Hex(ReadOnlySpan<byte>.Empty));
        Assert.Equal(
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            Checksums.Sha256Hex(Encoding.ASCII.GetBytes("abc")));
    }

    [Fact]
    public void EmptyAndInvalidSaveBodiesAreRejected()
    {
        Assert.Throws<ProjectRuleException>(() => ProjectRules.RequireJsonBody(ReadOnlyMemory<byte>.Empty));
        Assert.Throws<ProjectRuleException>(() => ProjectRules.RequireJsonBody(" \n\t"u8.ToArray()));
        Assert.Throws<ProjectRuleException>(() => ProjectRules.RequireJsonBody("not-json"u8.ToArray()));
        ProjectRules.RequireJsonBody("""{"solids":[]}"""u8.ToArray());
        Assert.Throws<ProjectRuleException>(() => ProjectRules.RequireJsonBody(new byte[ProjectRules.MaxBodyBytes + 1]));
    }

    [Fact]
    public void EmptyProjectNamesAreRejected()
    {
        Assert.Throws<ProjectRuleException>(() => ProjectRules.RequireName(null));
        Assert.Throws<ProjectRuleException>(() => ProjectRules.RequireName("   "));
        Assert.Equal("Bracket", ProjectRules.RequireName("  Bracket  "));
        Assert.Throws<ProjectRuleException>(() => ProjectRules.RequireName(new string('a', 201)));
    }
}
