//! A learner's settings as far as practice needs them, from `learner.settings-changed`.

use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

/// Whether lessons and exams include listening (and later speaking) exercises. On by default.
pub async fn listening_on(pool: &PgPool, user: Uuid) -> sqlx::Result<bool> {
    Ok(
        sqlx::query_scalar("SELECT listening_exercises FROM user_prefs WHERE user_id = $1")
            .bind(user)
            .fetch_optional(pool)
            .await?
            .unwrap_or(true),
    )
}

pub async fn set_listening(conn: &mut PgConnection, user: Uuid, on: bool) -> sqlx::Result<()> {
    sqlx::query(
        "INSERT INTO user_prefs (user_id, listening_exercises) VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET listening_exercises = EXCLUDED.listening_exercises",
    )
    .bind(user)
    .bind(on)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn delete_user(conn: &mut PgConnection, user: Uuid) -> sqlx::Result<u64> {
    Ok(sqlx::query("DELETE FROM user_prefs WHERE user_id = $1")
        .bind(user)
        .execute(conn)
        .await?
        .rows_affected())
}
