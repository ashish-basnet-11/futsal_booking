using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Futsal.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddPayAtVenue : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "gateway_reference",
                table: "payments",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "pay_at_venue",
                table: "bookings",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateIndex(
                name: "ix_payments_status",
                table: "payments",
                column: "status");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_payments_status",
                table: "payments");

            migrationBuilder.DropColumn(
                name: "gateway_reference",
                table: "payments");

            migrationBuilder.DropColumn(
                name: "pay_at_venue",
                table: "bookings");
        }
    }
}
