using Microsoft.EntityFrameworkCore;

namespace Futsal.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Session> Sessions => Set<Session>();
    public DbSet<Venue> Venues => Set<Venue>();
    public DbSet<VenueReview> VenueReviews => Set<VenueReview>();
    public DbSet<VenuePhoto> VenuePhotos => Set<VenuePhoto>();
    public DbSet<Court> Courts => Set<Court>();
    public DbSet<PricingRule> PricingRules => Set<PricingRule>();
    public DbSet<Booking> Bookings => Set<Booking>();
    public DbSet<Payment> Payments => Set<Payment>();

    protected override void ConfigureConventions(ModelConfigurationBuilder config)
    {
        // Store enums as readable text instead of numbers.
        config.Properties<UserRole>().HaveConversion<string>().HaveMaxLength(20);
        config.Properties<VenueStatus>().HaveConversion<string>().HaveMaxLength(20);
        config.Properties<BookingStatus>().HaveConversion<string>().HaveMaxLength(20);
        config.Properties<PaymentGateway>().HaveConversion<string>().HaveMaxLength(20);
        config.Properties<PaymentStatus>().HaveConversion<string>().HaveMaxLength(20);
    }

    protected override void OnModelCreating(ModelBuilder model)
    {
        // Lets the no-double-booking constraint combine "same court" with "overlapping time".
        // The constraint itself is raw SQL in the AddBlockedHours migration; EF has no API for it.
        model.HasPostgresExtension("btree_gist");

        model.Entity<User>().HasIndex(u => u.Email).IsUnique();

        model.Entity<Session>().HasIndex(s => s.TokenHash).IsUnique();

        model.Entity<Venue>(e =>
        {
            e.HasOne(v => v.Owner).WithMany().OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(v => v.Status);
            // Venues listed before reviews existed have to be reviewed too.
            e.Property(v => v.Status).HasDefaultValue(VenueStatus.Pending);
            e.Property(v => v.Revision).IsConcurrencyToken();
            e.ToTable(t =>
            {
                t.HasCheckConstraint("ck_venues_hours", "opens_at < closes_at");
                t.HasCheckConstraint("ck_venues_location", "(latitude IS NULL) = (longitude IS NULL)");
            });
        });

        model.Entity<VenueReview>(e =>
        {
            e.HasOne(r => r.Venue).WithMany().OnDelete(DeleteBehavior.Restrict);
            e.HasOne(r => r.Reviewer).WithMany().OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(r => new { r.VenueId, r.CreatedAt });
        });

        model.Entity<Court>(e =>
        {
            e.HasIndex(c => new { c.VenueId, c.Name }).IsUnique();
            e.ToTable(t => t.HasCheckConstraint("ck_courts_price", "base_price_paisa > 0"));
        });

        model.Entity<PricingRule>(e =>
        {
            e.HasIndex(r => new { r.CourtId, r.Day, r.StartsAt }).IsUnique().AreNullsDistinct(false);
            e.ToTable(t =>
            {
                t.HasCheckConstraint("ck_pricing_rules_hours", "starts_at < ends_at");
                t.HasCheckConstraint("ck_pricing_rules_price", "price_paisa > 0");
            });
        });

        model.Entity<Booking>(e =>
        {
            // Bookings are history, so deleting a court or user must not erase them.
            e.HasOne(b => b.Court).WithMany().OnDelete(DeleteBehavior.Restrict);
            e.HasOne(b => b.Player).WithMany().OnDelete(DeleteBehavior.Restrict);
            e.ToTable(t =>
            {
                t.HasCheckConstraint("ck_bookings_times", "starts_at < ends_at");
                t.HasCheckConstraint("ck_bookings_hold", "status <> 'Held' OR hold_expires_at IS NOT NULL");
                t.HasCheckConstraint("ck_bookings_player", "(player_id IS NULL) = (status = 'Blocked')");
            });
        });

        model.Entity<Payment>(e =>
        {
            e.HasOne(p => p.Booking).WithMany().OnDelete(DeleteBehavior.Restrict);
            // The same gateway transaction can never be recorded twice.
            e.HasIndex(p => new { p.Gateway, p.GatewayTransactionId }).IsUnique();
            e.HasIndex(p => p.Status);
            e.ToTable(t => t.HasCheckConstraint("ck_payments_amount", "amount_paisa > 0"));
        });
    }
}
