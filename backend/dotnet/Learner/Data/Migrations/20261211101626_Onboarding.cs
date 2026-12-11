using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Learner.Data.Migrations
{
    /// <inheritdoc />
    public partial class Onboarding : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "onboarded_at",
                table: "learners",
                type: "timestamp with time zone",
                nullable: true);

            // Learners from before onboarding existed already found their way: don't send them to /welcome.
            migrationBuilder.Sql("UPDATE learners SET onboarded_at = created_at;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "onboarded_at",
                table: "learners");
        }
    }
}
