using Microsoft.EntityFrameworkCore;
using MiniCAD.Domain.Entities;

namespace MiniCAD.Infrastructure.Persistence;

public sealed class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options)
        : base(options)
    {
    }

    public DbSet<User> Users => Set<User>();

    public DbSet<Project> Projects => Set<Project>();

    public DbSet<ProjectVersion> ProjectVersions => Set<ProjectVersion>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<User>(entity =>
        {
            entity.ToTable("users");
            entity.HasKey(user => user.Id);
            entity.Property(user => user.Id).HasColumnName("id");
            entity.Property(user => user.ExternalId).HasColumnName("external_id").IsRequired().HasMaxLength(200);
            entity.Property(user => user.CreatedAt).HasColumnName("created_at").IsRequired();
            entity.HasIndex(user => user.ExternalId).IsUnique();
        });

        modelBuilder.Entity<Project>(entity =>
        {
            entity.ToTable("projects", table =>
            {
                table.HasCheckConstraint("ck_projects_current_revision_nonnegative", "current_revision >= 0");
            });
            entity.HasKey(project => project.Id);
            entity.Property(project => project.Id).HasColumnName("id");
            entity.Property(project => project.OwnerId).HasColumnName("owner_id");
            entity.Property(project => project.Name).HasColumnName("name").IsRequired().HasMaxLength(200);
            entity.Property(project => project.CreatedAt).HasColumnName("created_at").IsRequired();
            entity.Property(project => project.UpdatedAt).HasColumnName("updated_at").IsRequired();
            entity.Property(project => project.CurrentRevision).HasColumnName("current_revision").IsRequired();
            entity.HasOne(project => project.Owner)
                .WithMany()
                .HasForeignKey(project => project.OwnerId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(project => project.OwnerId);
        });

        modelBuilder.Entity<ProjectVersion>(entity =>
        {
            entity.ToTable("project_versions", table =>
            {
                table.HasCheckConstraint("ck_project_versions_number_positive", "version_number > 0");
                table.HasCheckConstraint("ck_project_versions_checksum_sha256", "checksum ~ '^[0-9a-f]{64}$'");
            });
            entity.HasKey(version => version.Id);
            entity.Property(version => version.Id).HasColumnName("id");
            entity.Property(version => version.ProjectId).HasColumnName("project_id");
            entity.Property(version => version.VersionNumber).HasColumnName("version_number");
            entity.Property(version => version.ObjectKey).HasColumnName("object_key").IsRequired().HasMaxLength(512);
            entity.Property(version => version.Checksum).HasColumnName("checksum").IsRequired().HasMaxLength(64);
            entity.Property(version => version.CreatedAt).HasColumnName("created_at").IsRequired();
            entity.HasOne(version => version.Project)
                .WithMany(project => project.Versions)
                .HasForeignKey(version => version.ProjectId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(version => new { version.ProjectId, version.VersionNumber }).IsUnique();
        });
    }
}
