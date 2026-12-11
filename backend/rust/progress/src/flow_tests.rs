//! Recording activity against a real Postgres.
//! Needs `DATABASE_URL` (CI's Postgres service, or a local one); run with `--include-ignored`.

use common::events::Envelope;
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::events;

fn lesson(user: Uuid, local_time: &str, xp: i32) -> Envelope {
    let data = json!({
        "userId": user, "sessionId": Uuid::now_v7(), "courseId": "de-a1",
        "stationId": "de-a1-hallo", "zoneId": "de-a1-zone-1", "correct": 6, "total": 8,
        "durationSec": 300, "xp": xp, "newWordIds": [],
        "skillScores": { "reading": 1.0, "listening": 0.5 }, "localTime": local_time
    });
    Envelope::new("practice.lesson-completed", 1, data, Some(user))
}

fn review(user: Uuid, local_time: &str, correct: bool) -> Envelope {
    let data = json!({
        "userId": user, "reviewId": Uuid::now_v7(), "courseId": "de-a1", "cardId": Uuid::now_v7(),
        "wordId": "de-hallo", "rating": if correct { 3 } else { 1 }, "correct": correct,
        "durationMs": 4000, "state": "review", "localTime": local_time
    });
    Envelope::new("review.card-reviewed", 1, data, Some(user))
}

async fn scalar(pool: &PgPool, sql: &'static str, user: Uuid) -> i64 {
    sqlx::query_scalar(sql)
        .bind(user)
        .fetch_one(pool)
        .await
        .unwrap()
}

async fn outbox(pool: &PgPool, kind: &str) -> i64 {
    sqlx::query_scalar("SELECT count(*) FROM outbox_messages WHERE type = $1")
        .bind(kind)
        .fetch_one(pool)
        .await
        .unwrap()
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn a_redelivered_event_counts_once(pool: PgPool) {
    let user = Uuid::now_v7();
    let event = lesson(user, "2026-12-10T19:00:00+07:00", 20);
    events::handle(&pool, event.clone()).await.unwrap();
    events::handle(&pool, event).await.unwrap();

    assert_eq!(
        scalar(
            &pool,
            "SELECT COALESCE(sum(xp), 0)::bigint FROM xp_ledger WHERE user_id = $1",
            user
        )
        .await,
        20
    );
    assert_eq!(
        scalar(
            &pool,
            "SELECT xp::bigint FROM daily_activity WHERE user_id = $1",
            user
        )
        .await,
        20
    );
    assert_eq!(
        scalar(
            &pool,
            "SELECT seconds FROM course_time WHERE user_id = $1",
            user
        )
        .await,
        300
    );
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn days_follow_the_learners_clock(pool: PgPool) {
    let user = Uuid::now_v7();
    // 23:30 in Ho Chi Minh City is still the 10th there, though the 11th has begun nowhere near.
    events::handle(&pool, lesson(user, "2026-12-10T23:30:00+07:00", 20))
        .await
        .unwrap();
    // Next morning in Berlin, after flying (the clock of the event decides).
    events::handle(&pool, review(user, "2026-12-11T08:00:00+01:00", true))
        .await
        .unwrap();

    assert_eq!(
        scalar(
            &pool,
            "SELECT count(*) FROM daily_activity WHERE user_id = $1",
            user
        )
        .await,
        2
    );
    assert_eq!(
        scalar(
            &pool,
            "SELECT current::bigint FROM streaks WHERE user_id = $1",
            user
        )
        .await,
        2
    );
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn the_goal_is_reached_once_a_day(pool: PgPool) {
    let user = Uuid::now_v7();
    for _ in 0..3 {
        events::handle(&pool, lesson(user, "2026-12-11T09:00:00+00:00", 20))
            .await
            .unwrap();
    }
    assert_eq!(outbox(&pool, "progress.daily-goal-reached").await, 1);
    assert_eq!(outbox(&pool, "progress.daily-xp-changed").await, 3);
    assert_eq!(
        outbox(&pool, "progress.streak-changed").await,
        1,
        "the streak changed only on the first activity of the day"
    );
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn reviews_count_answers_and_skills_average(pool: PgPool) {
    let user = Uuid::now_v7();
    events::handle(&pool, review(user, "2026-12-11T09:00:00+00:00", true))
        .await
        .unwrap();
    events::handle(&pool, review(user, "2026-12-11T09:01:00+00:00", false))
        .await
        .unwrap();
    events::handle(&pool, lesson(user, "2026-12-11T10:00:00+00:00", 20))
        .await
        .unwrap();
    let (answers, correct, reviews, lessons): (i32, i32, i32, i32) = sqlx::query_as(
        "SELECT answers, correct, reviews, lessons FROM daily_activity WHERE user_id = $1",
    )
    .bind(user)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!((answers, correct, reviews, lessons), (10, 7, 2, 1));

    let listening: f64 = sqlx::query_scalar(
        "SELECT score FROM skill_scores WHERE user_id = $1 AND skill = 'listening'",
    )
    .bind(user)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(listening, 50.0);
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn deleting_an_account_removes_its_progress(pool: PgPool) {
    let user = Uuid::now_v7();
    events::handle(&pool, lesson(user, "2026-12-11T10:00:00+00:00", 20))
        .await
        .unwrap();
    events::handle(
        &pool,
        Envelope::new(
            "identity.account-deleted",
            1,
            json!({ "userId": user }),
            Some(user),
        ),
    )
    .await
    .unwrap();
    for sql in [
        "SELECT count(*) FROM xp_ledger WHERE user_id = $1",
        "SELECT count(*) FROM daily_activity WHERE user_id = $1",
        "SELECT count(*) FROM streaks WHERE user_id = $1",
        "SELECT count(*) FROM skill_scores WHERE user_id = $1",
    ] {
        assert_eq!(scalar(&pool, sql, user).await, 0, "{sql}");
    }
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn reads_days_accuracy_and_totals_back(pool: PgPool) {
    use chrono::NaiveDate;

    use crate::stats::{self, Day};

    let user = Uuid::now_v7();
    events::handle(&pool, lesson(user, "2026-12-09T10:00:00+00:00", 20))
        .await
        .unwrap();
    events::handle(&pool, review(user, "2026-12-11T10:00:00+00:00", false))
        .await
        .unwrap();

    let d = |day| NaiveDate::from_ymd_opt(2026, 12, day).unwrap();
    let days = stats::days(&pool, user, d(7), d(13)).await.unwrap();
    assert_eq!(
        days.get(&d(9)),
        Some(&Day {
            xp: 20,
            active: true
        })
    );
    assert_eq!(
        days.get(&d(11)),
        Some(&Day {
            xp: 1,
            active: true
        })
    );
    assert_eq!(days.get(&d(10)), None);

    let (accuracy, answers) = stats::accuracy(&pool, user, d(1), d(11)).await.unwrap();
    assert_eq!(answers, 9);
    assert!((accuracy.unwrap() - 6.0 / 9.0 * 100.0).abs() < 1e-9);

    let (xp, seconds, since) = stats::totals(&pool, user).await.unwrap();
    assert_eq!((xp, seconds, since), (21, 304, Some(d(9))));
    assert_eq!(
        stats::course_seconds(&pool, user, "de-a1").await.unwrap(),
        304
    );
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn a_higher_goal_from_settings_needs_more_xp(pool: PgPool) {
    let user = Uuid::now_v7();
    let settings = Envelope::new(
        "learner.settings-changed",
        1,
        json!({ "userId": user, "dailyGoalXp": 50, "timezone": "Europe/Berlin", "showIpa": null }),
        Some(user),
    );
    events::handle(&pool, settings).await.unwrap();
    let prefs = crate::stats::prefs(&pool, user).await.unwrap();
    assert_eq!((prefs.goal, prefs.timezone.as_str()), (50, "Europe/Berlin"));

    // 40 XP no longer reaches the goal; 60 does.
    for _ in 0..2 {
        events::handle(&pool, lesson(user, "2026-12-11T09:00:00+01:00", 20))
            .await
            .unwrap();
    }
    assert_eq!(outbox(&pool, "progress.daily-goal-reached").await, 0);
    events::handle(&pool, lesson(user, "2026-12-11T10:00:00+01:00", 20))
        .await
        .unwrap();
    assert_eq!(outbox(&pool, "progress.daily-goal-reached").await, 1);

    // Only the goal changes; the zone stays.
    events::handle(
        &pool,
        Envelope::new(
            "learner.settings-changed",
            1,
            json!({ "userId": user, "dailyGoalXp": 10 }),
            Some(user),
        ),
    )
    .await
    .unwrap();
    let prefs = crate::stats::prefs(&pool, user).await.unwrap();
    assert_eq!((prefs.goal, prefs.timezone.as_str()), (10, "Europe/Berlin"));
}
