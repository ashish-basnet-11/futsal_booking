using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Futsal.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddBlockedHours : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<Guid>(
                name: "player_id",
                table: "bookings",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AddColumn<string>(
                name: "note",
                table: "bookings",
                type: "text",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_bookings_player",
                table: "bookings",
                sql: "(player_id IS NULL) = (status = 'Blocked')");

            // Blocked hours can't overlap bookings either. EF has no API for this constraint.
            migrationBuilder.Sql("""
                ALTER TABLE bookings DROP CONSTRAINT ex_bookings_no_overlap;
                ALTER TABLE bookings ADD CONSTRAINT ex_bookings_no_overlap
                EXCLUDE USING gist (court_id WITH =, tstzrange(starts_at, ends_at) WITH &&)
                WHERE (status IN ('Held', 'Confirmed', 'Blocked'));
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Blocked hours have no player, so the old table can't hold them.
            migrationBuilder.Sql("DELETE FROM bookings WHERE status = 'Blocked';");
            migrationBuilder.Sql("""
                ALTER TABLE bookings DROP CONSTRAINT ex_bookings_no_overlap;
                ALTER TABLE bookings ADD CONSTRAINT ex_bookings_no_overlap
                EXCLUDE USING gist (court_id WITH =, tstzrange(starts_at, ends_at) WITH &&)
                WHERE (status IN ('Held', 'Confirmed'));
                """);

            migrationBuilder.DropCheckConstraint(
                name: "ck_bookings_player",
                table: "bookings");

            migrationBuilder.DropColumn(
                name: "note",
                table: "bookings");

            migrationBuilder.AlterColumn<Guid>(
                name: "player_id",
                table: "bookings",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);
        }
    }
}
