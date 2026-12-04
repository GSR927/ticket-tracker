using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using TicketTracker.Api.Domain;

namespace TicketTracker.Api.Data.Configurations;

internal sealed class TicketConfiguration : IEntityTypeConfiguration<Ticket>
{
    public void Configure(EntityTypeBuilder<Ticket> builder)
    {
        // Column names follow the data model in the brief (snake_case), and the CHECK constraints make the
        // database itself reject values outside the allowed sets, even if someone bypasses the API.
        builder.ToTable("tickets", table =>
        {
            table.HasCheckConstraint("ck_tickets_status", "[status] IN ('open', 'in_progress', 'closed')");
            table.HasCheckConstraint("ck_tickets_priority", "[priority] IN ('low', 'medium', 'high')");
        });

        builder.HasKey(t => t.Id).HasName("pk_tickets");
        builder.Property(t => t.Id).HasColumnName("id");

        builder.Property(t => t.Title)
            .HasColumnName("title")
            .HasMaxLength(Ticket.TitleMaxLength)
            .IsRequired();

        builder.Property(t => t.Description)
            .HasColumnName("description")
            .HasMaxLength(Ticket.DescriptionMaxLength);

        // Enums are stored as readable strings ('in_progress', not 1). The converters reuse the same
        // spelling as the JSON API so there is exactly one mapping in the codebase.
        builder.Property(t => t.Status)
            .HasColumnName("status")
            .HasConversion(v => v.ToValue(), v => TicketEnumValues.ParseStatus(v))
            .HasMaxLength(20)
            .IsUnicode(false)
            .IsRequired();

        builder.Property(t => t.Priority)
            .HasColumnName("priority")
            .HasConversion(v => v.ToValue(), v => TicketEnumValues.ParsePriority(v))
            .HasMaxLength(10)
            .IsUnicode(false)
            .IsRequired();

        builder.Property(t => t.CreatedAt).HasColumnName("created_at");
        builder.Property(t => t.UpdatedAt).HasColumnName("updated_at");

        builder.Property(t => t.RowVersion)
            .HasColumnName("row_version")
            .IsRowVersion();

        // The list endpoint sorts newest-first and usually filters by status, so both shapes are indexed.
        builder.HasIndex(t => t.CreatedAt).HasDatabaseName("ix_tickets_created_at");
        builder.HasIndex(t => new { t.Status, t.CreatedAt }).HasDatabaseName("ix_tickets_status_created_at");
    }
}
