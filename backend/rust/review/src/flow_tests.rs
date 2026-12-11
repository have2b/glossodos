//! Cards against a real Postgres, with catalog faked by a local server.
//! Needs `DATABASE_URL` (CI's Postgres service, or a local one); run with `--include-ignored`.

use axum::{Json, Router, routing::post};
use chrono::{Duration, TimeZone, Utc};
use common::events::Envelope;
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    cards::{self, Prefs, Source},
    events,
    peers::Catalog,
    scheduling::{CardState, Grade},
};

async fn spawn_catalog() -> Catalog {
    let app = Router::new().route(
        "/internal/words/batch",
        post(|Json(body): Json<Value>| async move {
            let words: Vec<Value> = body["ids"]
                .as_array()
                .unwrap()
                .iter()
                .filter_map(|id| id.as_str())
                .filter(|id| !id.contains("unknown"))
                .map(|id| {
                    json!({ "word": {
                        "id": id, "language": "de", "lemma": id.trim_start_matches("de-"),
                        "article": "der", "partOfSpeech": "noun", "ipa": null, "audioUrl": null,
                        "forms": [], "translation": "x", "example": null
                    }, "zone": 2 })
                })
                .collect();
            Json(words)
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    Catalog::at(&format!("http://{address}"))
}

fn words(n: usize) -> Vec<String> {
    (0..n).map(|i| format!("de-word-{i:02}")).collect()
}

async fn add(pool: &PgPool, user: Uuid, words: &[String]) -> u64 {
    let mut conn = pool.acquire().await.unwrap();
    cards::create(&mut conn, user, "de-a1", words, Source::Lesson, Utc::now())
        .await
        .unwrap()
}

fn lesson_event(user: Uuid, words: &[&str]) -> Envelope {
    let data = json!({
        "userId": user, "sessionId": Uuid::now_v7(), "courseId": "de-a1",
        "stationId": "de-a1-am-bahnhof", "zoneId": "de-a1-zone-2", "correct": 4, "total": 5,
        "durationSec": 252, "xp": 20, "newWordIds": words,
        "skillScores": {}, "localTime": "2026-12-04T19:30:05+07:00"
    });
    Envelope::new("practice.lesson-completed", 1, data, Some(user))
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn a_lesson_creates_one_card_per_word_even_when_redelivered(pool: PgPool) {
    let user = Uuid::now_v7();
    let event = lesson_event(user, &["de-bahnhof", "de-gleis"]);
    events::handle(&pool, event.clone()).await.unwrap();
    events::handle(&pool, event).await.unwrap();
    // Another lesson repeating a word doesn't duplicate it either.
    events::handle(&pool, lesson_event(user, &["de-gleis", "de-zug"]))
        .await
        .unwrap();

    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM cards WHERE user_id = $1")
        .bind(user)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(count, 3);
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn new_cards_respect_the_daily_limit(pool: PgPool) {
    let user = Uuid::now_v7();
    add(&pool, user, &words(15)).await;
    let prefs = Prefs::default(); // 10 a day
    let now = Utc::now();

    let left = cards::new_left_today(&pool, user, &prefs, now)
        .await
        .unwrap();
    assert_eq!(left, 10);
    let queue = cards::queue(&pool, user, None, 20, left, now)
        .await
        .unwrap();
    assert_eq!(queue.len(), 10);
    assert_eq!(
        queue[0].word_id, "de-word-00",
        "new cards in the order they came"
    );

    // Starting three new cards leaves seven for today.
    for card in &queue[..3] {
        let mut tx = pool.begin().await.unwrap();
        cards::rate(
            &mut tx,
            user,
            card.id,
            Uuid::now_v7(),
            Grade::from_number(3).unwrap(),
            1000,
            &prefs,
            now,
        )
        .await
        .unwrap()
        .unwrap();
        tx.commit().await.unwrap();
    }
    assert_eq!(
        cards::new_left_today(&pool, user, &prefs, now)
            .await
            .unwrap(),
        7
    );
    let counts = cards::counts(&pool, user, None, 7, now).await.unwrap();
    assert_eq!(counts.due_new, 7);
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn the_limit_resets_at_local_midnight(pool: PgPool) {
    let user = Uuid::now_v7();
    add(&pool, user, &words(3)).await;
    let prefs = Prefs {
        new_per_day: 1,
        timezone: "Asia/Ho_Chi_Minh".into(),
        ..Prefs::default()
    };
    // 23:30 in Ho Chi Minh City.
    let late = Utc.with_ymd_and_hms(2026, 12, 11, 16, 30, 0).unwrap();
    let card = cards::queue(&pool, user, None, 5, 1, late).await.unwrap()[0].clone();
    let mut tx = pool.begin().await.unwrap();
    cards::rate(
        &mut tx,
        user,
        card.id,
        Uuid::now_v7(),
        Grade::from_number(4).unwrap(),
        0,
        &prefs,
        late,
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();

    assert_eq!(
        cards::new_left_today(&pool, user, &prefs, late)
            .await
            .unwrap(),
        0
    );
    let after_midnight = late + Duration::minutes(31);
    assert_eq!(
        cards::new_left_today(&pool, user, &prefs, after_midnight)
            .await
            .unwrap(),
        1
    );
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn due_cards_come_before_new_ones_and_a_retry_applies_once(pool: PgPool) {
    let user = Uuid::now_v7();
    add(&pool, user, &words(2)).await;
    let prefs = Prefs::default();
    let start = Utc::now() - Duration::hours(1);

    let first = cards::queue(&pool, user, None, 5, 10, start).await.unwrap()[1].clone();
    let review_id = Uuid::now_v7();
    for _ in 0..2 {
        let mut tx = pool.begin().await.unwrap();
        cards::rate(
            &mut tx,
            user,
            first.id,
            review_id,
            Grade::from_number(1).unwrap(),
            0,
            &prefs,
            start,
        )
        .await
        .unwrap();
        tx.commit().await.unwrap();
    }
    let logs: i64 = sqlx::query_scalar("SELECT count(*) FROM review_logs WHERE card_id = $1")
        .bind(first.id)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(logs, 1, "the retried rating was applied once");

    // An hour later the "Again" card is due and comes first.
    let queue = cards::queue(&pool, user, None, 5, 10, Utc::now())
        .await
        .unwrap();
    assert_eq!(queue[0].id, first.id);
    assert_eq!(queue[0].memory().state, CardState::Learning);
    assert_eq!(queue.len(), 2);
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn unknown_words_are_left_out_and_cached(pool: PgPool) {
    let catalog = spawn_catalog().await;
    let ids = vec!["de-bahnhof".to_owned(), "de-unknown".to_owned()];
    let found = catalog.words(&ids, "en").await.unwrap();
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].word.lemma, "bahnhof");
    assert_eq!(found[0].zone, 2);
    // Second call is served from the cache, unknown included.
    assert_eq!(catalog.words(&ids, "en").await.unwrap().len(), 1);
    drop(pool);
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn deleting_an_account_removes_everything(pool: PgPool) {
    let user = Uuid::now_v7();
    add(&pool, user, &words(2)).await;
    let data = json!({ "userId": user });
    events::handle(
        &pool,
        Envelope::new("identity.account-deleted", 1, data, Some(user)),
    )
    .await
    .unwrap();
    let left: i64 = sqlx::query_scalar("SELECT count(*) FROM cards WHERE user_id = $1")
        .bind(user)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(left, 0);
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn settings_change_the_new_card_limit_and_time_zone(pool: PgPool) {
    let user = Uuid::now_v7();
    add(&pool, user, &words(15)).await;
    let settings = |data: Value| Envelope::new("learner.settings-changed", 1, data, Some(user));

    let event =
        settings(json!({ "userId": user, "newCardsPerDay": 5, "timezone": "Asia/Ho_Chi_Minh" }));
    events::handle(&pool, event.clone()).await.unwrap();
    events::handle(&pool, event).await.unwrap();
    let prefs = cards::prefs(&pool, user).await.unwrap();
    assert_eq!(prefs.new_per_day, 5);
    assert_eq!(prefs.timezone, "Asia/Ho_Chi_Minh");
    assert_eq!(
        cards::new_left_today(&pool, user, &prefs, Utc::now())
            .await
            .unwrap(),
        5
    );

    // Fields the event doesn't carry stay; an unknown zone is ignored.
    events::handle(
        &pool,
        settings(json!({ "userId": user, "newCardsPerDay": 20, "timezone": "Mars/Olympus", "showIpa": false })),
    )
    .await
    .unwrap();
    let prefs = cards::prefs(&pool, user).await.unwrap();
    assert_eq!(prefs.new_per_day, 20);
    assert_eq!(prefs.timezone, "Asia/Ho_Chi_Minh");

    // A change review doesn't follow writes nothing for a new user.
    let other = Uuid::now_v7();
    events::handle(
        &pool,
        Envelope::new(
            "learner.settings-changed",
            1,
            json!({ "userId": other, "dailyGoalXp": 50 }),
            Some(other),
        ),
    )
    .await
    .unwrap();
    let rows: i64 = sqlx::query_scalar("SELECT count(*) FROM user_prefs WHERE user_id = $1")
        .bind(other)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(rows, 0);
}
