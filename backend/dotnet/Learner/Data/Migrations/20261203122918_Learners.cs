using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Learner.Data.Migrations
{
    /// <inheritdoc />
    public partial class Learners : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "learners",
                columns: table => new
                {
                    user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    pass_number = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    display_name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    native_language = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    ui_language = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_learners", x => x.user_id);
                });

            migrationBuilder.CreateTable(
                name: "pass_number_counters",
                columns: table => new
                {
                    year = table.Column<int>(type: "integer", nullable: false),
                    last = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_pass_number_counters", x => x.year);
                });

            migrationBuilder.CreateIndex(
                name: "IX_learners_pass_number",
                table: "learners",
                column: "pass_number",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "learners");

            migrationBuilder.DropTable(
                name: "pass_number_counters");
        }
    }
}
