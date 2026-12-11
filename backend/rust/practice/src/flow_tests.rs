//! The session flow against a real Postgres, with catalog and learner faked by a local server.
//! Needs `DATABASE_URL` (CI's Postgres service, or a local one); run with `--include-ignored`.

use std::sync::{Arc, Mutex};

use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    routing::get,
};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

use common::events::Envelope;

use crate::{
    events,
    grading::Response,
    peers::Peers,
    sessions::{self, SessionView},
};

/// What the fake learner answers for access, per station (default: allowed, `now`).
#[derive(Clone, Default)]
struct Fake {
    locked: Arc<Mutex<Vec<String>>>,
}

fn exercise(id: &str, station: &str, skill: &str, kind: &str) -> Value {
    if kind == "build" {
        return json!({
            "id": id, "stationId": station, "kind": "build", "skill": skill,
            "instruction": "Build the sentence", "text": null, "hint": null,
            "options": ["fährt", "Wann", "Zug", "der", "ab", "?"],
            "answer": { "tokens": ["Wann", "fährt", "der", "Zug", "ab", "?"] }, "note": "abfahren"
        });
    }
    if kind == "speak" {
        return json!({
            "id": id, "stationId": station, "kind": "speak", "skill": skill,
            "instruction": "Say it out loud", "text": "Der Zug ist pünktlich.", "hint": "The train is on time.",
            "options": [], "answer": {}, "note": null, "audioUrl": "https://audio.example/9d0e.mp3"
        });
    }
    if kind == "listen" {
        return json!({
            "id": id, "stationId": station, "kind": "listen", "skill": skill,
            "instruction": "What did you hear?", "text": "Wir wohnen in Hamburg.", "hint": null,
            "options": ["We live in Hamburg.", "We come from Hamburg."], "answer": { "index": 0 },
            "note": null, "audioUrl": "https://audio.example/5f1c.mp3"
        });
    }
    json!({
        "id": id, "stationId": station, "kind": kind, "skill": skill,
        "instruction": "Pick", "text": "Ich ___ eine Fahrkarte.", "hint": null,
        "options": ["möchte", "möchten", "mag"], "answer": { "index": 0 }, "note": null
    })
}

fn station(id: &str, kind: &str, title: &str) -> Value {
    json!({
        "id": id, "courseId": "de-a1", "zoneId": "de-a1-zone-1", "kind": kind, "title": title,
        "number": 1, "minutes": 5, "xp": if kind == "exam" { 50 } else { 20 },
        "passMark": if kind == "exam" { json!(0.8) } else { Value::Null },
        "questions": 3, "wordIds": ["de-bahnhof"]
    })
}

async fn spawn_peers() -> (Peers, Fake) {
    let fake = Fake::default();
    let app = Router::new()
        .route(
            "/internal/users/{user}/stations/{station}/access",
            get(
                |State(fake): State<Fake>, Path((_, station)): Path<(Uuid, String)>| async move {
                    let locked = fake.locked.lock().unwrap().contains(&station);
                    Json(json!({ "allowed": !locked, "reason": if locked { "locked" } else { "now" } }))
                },
            ),
        )
        .route(
            "/internal/stations/{id}",
            get(|Path(id): Path<String>| async move {
                match id.as_str() {
                    "lesson" => Json(station("lesson", "lesson", "Am Bahnhof")).into_response(),
                    "next" => Json(station("next", "lesson", "Einkaufen")).into_response(),
                    "hoeren" => Json(station("hoeren", "lesson", "Hören")).into_response(),
                    "exam" => Json(station("exam", "exam", "Prüfung")).into_response(),
                    "zwei" => Json(station("zwei", "lesson", "Im Café")).into_response(),
                    _ => StatusCode::NOT_FOUND.into_response(),
                }
            }),
        )
        .route(
            "/internal/stations/{id}/exercises",
            get(|Path(id): Path<String>| async move {
                let mut list = vec![
                    exercise("x1", &id, "reading", "choice"),
                    exercise("x2", &id, "writing", "build"),
                    exercise("x3", &id, "writing", "gap"),
                ];
                if id == "hoeren" {
                    list.push(exercise("x4", &id, "listening", "listen"));
                    list.push(exercise("x5", &id, "speaking", "speak"));
                }
                Json(Value::Array(list))
            }),
        )
        .route(
            "/internal/zones/{id}/exercises",
            get(|| async {
                Json(Value::Array(
                    (0..5)
                        .map(|i| exercise(&format!("z{i}"), "lesson", "reading", "choice"))
                        .collect(),
                ))
            }),
        )
        .route(
            "/internal/courses/{id}/outline",
            get(|| async {
                Json(json!({ "courseId": "de-a1", "stations": [
                    { "id": "lesson", "zoneId": "z", "zoneNumber": 1, "kind": "lesson", "number": 1 },
                    { "id": "next", "zoneId": "z", "zoneNumber": 1, "kind": "lesson", "number": 2 },
                    { "id": "exam", "zoneId": "z", "zoneNumber": 1, "kind": "exam", "number": 3 },
                    { "id": "zwei", "zoneId": "z2", "zoneNumber": 2, "kind": "lesson", "number": 4 }
                ]}))
            }),
        )
        .with_state(fake.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    (Peers::at(&base, &base), fake)
}

/// The right response for question `n` of a session (looked up in the snapshot, as a test may).
async fn right_answer(pool: &PgPool, session: Uuid, n: usize) -> Response {
    let snapshot: sqlx::types::Json<crate::peers::Exercise> = sqlx::query_scalar(
        "SELECT snapshot FROM session_items WHERE session_id = $1 AND ordinal = $2",
    )
    .bind(session)
    .bind(n as i32)
    .fetch_one(pool)
    .await
    .unwrap();
    let x = snapshot.0;
    match x.answer.tokens {
        Some(tokens) => Response::Tokens {
            tokens: tokens
                .iter()
                .map(|t| x.options.iter().position(|o| o == t).unwrap())
                .collect(),
        },
        None => Response::Choice {
            choice: x.answer.index.unwrap(),
        },
    }
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn a_lesson_from_start_to_finish(pool: PgPool) {
    let (peers, _) = spawn_peers().await;
    let user = Uuid::now_v7();

    let started = sessions::start(&pool, &peers, user, "lesson", "en", false)
        .await
        .unwrap();
    assert_eq!(started.questions.len(), 3);
    assert_eq!((started.position, started.xp), (0, 0));
    assert_eq!(started.station.name, "Am Bahnhof");

    // Starting again resumes the same session.
    let again = sessions::start(&pool, &peers, user, "lesson", "en", false)
        .await
        .unwrap();
    assert_eq!(again.id, started.id);

    // Out of order is refused.
    let err = sessions::answer(
        &pool,
        user,
        started.id,
        1,
        Some(Response::Choice { choice: 0 }),
    )
    .await
    .unwrap_err();
    assert_eq!(err.code.as_deref(), Some("out-of-order"));

    let right = right_answer(&pool, started.id, 0).await;
    let result = sessions::answer(&pool, user, started.id, 0, Some(right.clone()))
        .await
        .unwrap();
    assert!(result.correct);
    // The same answer again is the same result; another one is refused.
    assert_eq!(
        sessions::answer(&pool, user, started.id, 0, Some(right))
            .await
            .unwrap(),
        result
    );
    let right_build = right_answer(&pool, started.id, 1).await;
    sessions::answer(&pool, user, started.id, 1, Some(right_build))
        .await
        .unwrap();

    // Finishing early is refused.
    let err = sessions::finish(&pool, &peers, user, started.id, 0)
        .await
        .unwrap_err();
    assert_eq!(err.code.as_deref(), Some("unanswered"));

    let skipped = sessions::answer(&pool, user, started.id, 2, None)
        .await
        .unwrap();
    assert!(!skipped.correct && skipped.skipped);
    assert_eq!(skipped.correct_answer, "möchte");

    // A reload resumes where the learner was.
    let resumed = sessions::load(&pool, user, started.id).await.unwrap();
    assert_eq!(
        (resumed.position, resumed.xp),
        (3, 2 * sessions::XP_PER_CORRECT)
    );

    let done = sessions::finish(&pool, &peers, user, started.id, 420)
        .await
        .unwrap();
    assert_eq!(
        (done.correct, done.total, done.xp, done.passed),
        (2, 3, 20, None)
    );
    assert_eq!(
        done.next_station.as_ref().map(|s| s.name.as_str()),
        Some("Einkaufen")
    );
    // Finishing twice returns the same result and publishes once.
    assert_eq!(
        sessions::finish(&pool, &peers, user, started.id, 420)
            .await
            .unwrap(),
        done
    );

    let (kind, payload): (String, Value) =
        sqlx::query_as("SELECT type, payload FROM outbox_messages")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(kind, "practice.lesson-completed");
    let data = &payload["data"];
    assert_eq!(data["stationId"], "lesson");
    assert_eq!(data["correct"], 2);
    assert_eq!(data["newWordIds"], json!(["de-bahnhof"]));
    assert!(data["localTime"].as_str().unwrap().ends_with("+07:00"));

    // Another learner can't see it.
    let err = sessions::load(&pool, Uuid::now_v7(), started.id)
        .await
        .unwrap_err();
    assert_eq!(err.status, 404);
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn locked_and_unknown_stations_cannot_start(pool: PgPool) {
    let (peers, fake) = spawn_peers().await;
    fake.locked.lock().unwrap().push("exam".into());
    let user = Uuid::now_v7();

    let err = sessions::start(&pool, &peers, user, "exam", "en", false)
        .await
        .unwrap_err();
    assert_eq!((err.status, err.code.as_deref()), (403, Some("locked")));
    let err = sessions::start(&pool, &peers, user, "nowhere", "en", false)
        .await
        .unwrap_err();
    assert_eq!(
        (err.status, err.code.as_deref()),
        (404, Some("unknown-station"))
    );
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn a_failed_exam_earns_nothing(pool: PgPool) {
    let (peers, _) = spawn_peers().await;
    let user = Uuid::now_v7();
    let exam = sessions::start(&pool, &peers, user, "exam", "en", false)
        .await
        .unwrap();
    assert_eq!(exam.kind, "exam");
    assert_eq!(exam.questions.len(), 5);
    for n in 0..5 {
        sessions::answer(&pool, user, exam.id, n, None)
            .await
            .unwrap();
    }
    let result = sessions::finish(&pool, &peers, user, exam.id, 0)
        .await
        .unwrap();
    assert_eq!(
        (result.passed, result.xp, result.next_station),
        (Some(false), 0, None)
    );

    let (kind, payload): (String, Value) =
        sqlx::query_as("SELECT type, payload FROM outbox_messages")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(kind, "practice.exam-finished");
    assert_eq!(payload["data"]["passed"], false);
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn abandoning_lets_the_learner_start_over(pool: PgPool) {
    let (peers, _) = spawn_peers().await;
    let user = Uuid::now_v7();
    let first = sessions::start(&pool, &peers, user, "lesson", "en", false)
        .await
        .unwrap();
    sessions::abandon(&pool, user, first.id).await.unwrap();

    let err = sessions::answer(&pool, user, first.id, 0, None)
        .await
        .unwrap_err();
    assert_eq!(err.code.as_deref(), Some("session-closed"));

    let second = sessions::start(&pool, &peers, user, "lesson", "en", false)
        .await
        .unwrap();
    assert_ne!(second.id, first.id);

    // Account deletion removes everything.
    let mut conn = pool.acquire().await.unwrap();
    assert_eq!(sessions::delete_user(&mut conn, user).await.unwrap(), 2);
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn speaking_drills_need_speech_recognition_and_grade_the_transcript(pool: PgPool) {
    let (peers, _) = spawn_peers().await;
    let user = Uuid::now_v7();
    let speak = |view: &SessionView| {
        view.questions
            .iter()
            .find(|q| q.kind == "speak")
            .map(|q| q.n)
    };

    let without = sessions::start(&pool, &peers, user, "hoeren", "en", false)
        .await
        .unwrap();
    assert_eq!(speak(&without), None);
    sessions::abandon(&pool, user, without.id).await.unwrap();

    let with = sessions::start(&pool, &peers, user, "hoeren", "en", true)
        .await
        .unwrap();
    let n = speak(&with).expect("a speaking drill");
    // The sentence to say is shown, with a clip of how it sounds.
    let q = &with.questions[n];
    assert_eq!(q.text.as_deref(), Some("Der Zug ist pünktlich."));
    assert_eq!(
        q.audio_url.as_deref(),
        Some("https://audio.example/9d0e.mp3")
    );

    for i in 0..n {
        sessions::answer(&pool, user, with.id, i, None)
            .await
            .unwrap();
    }
    let too_long = sessions::answer(
        &pool,
        user,
        with.id,
        n,
        Some(Response::Spoken {
            transcript: "x".repeat(crate::grading::MAX_TRANSCRIPT + 1),
        }),
    )
    .await
    .unwrap_err();
    assert_eq!(too_long.status, 422);

    let result = sessions::answer(
        &pool,
        user,
        with.id,
        n,
        Some(Response::Spoken {
            transcript: "der zug ist pünktlich".into(),
        }),
    )
    .await
    .unwrap();
    assert!(result.correct);
    assert_eq!(result.correct_answer, "Der Zug ist pünktlich.");
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn listening_exercises_follow_the_setting(pool: PgPool) {
    let (peers, _) = spawn_peers().await;
    let user = Uuid::now_v7();
    let kinds = |view: &SessionView| -> Vec<String> {
        view.questions.iter().map(|q| q.kind.clone()).collect()
    };

    let with = sessions::start(&pool, &peers, user, "hoeren", "en", false)
        .await
        .unwrap();
    // The clip stands in for the sentence, which only the answer result reveals.
    let listen = with.questions.iter().find(|q| q.kind == "listen").unwrap();
    assert_eq!(listen.text, None);
    assert_eq!(
        listen.audio_url.as_deref(),
        Some("https://audio.example/5f1c.mp3")
    );
    for q in &with.questions {
        let result = sessions::answer(&pool, user, with.id, q.n, None)
            .await
            .unwrap();
        let expected = (q.kind == "listen").then(|| "Wir wohnen in Hamburg.".to_string());
        assert_eq!(result.transcript, expected);
    }
    sessions::abandon(&pool, user, with.id).await.unwrap();

    let off = Envelope::new(
        "learner.settings-changed",
        1,
        json!({ "userId": user, "listeningExercises": false, "timezone": "UTC" }),
        Some(user),
    );
    events::handle(&pool, off.clone()).await.unwrap();
    events::handle(&pool, off).await.unwrap();
    let without = sessions::start(&pool, &peers, user, "hoeren", "en", false)
        .await
        .unwrap();
    assert_eq!(without.questions.len(), 3);
    assert!(!kinds(&without).contains(&"listen".to_string()));

    // A change that doesn't mention listening leaves it off.
    events::handle(
        &pool,
        Envelope::new(
            "learner.settings-changed",
            1,
            json!({ "userId": user, "dailyGoalXp": 50 }),
            Some(user),
        ),
    )
    .await
    .unwrap();
    assert!(!crate::prefs::listening_on(&pool, user).await.unwrap());
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
async fn a_placement_test_picks_the_start_zone(pool: PgPool) {
    let (peers, fake) = spawn_peers().await;
    let user = Uuid::now_v7();

    let started = sessions::start_placement(&pool, &peers, user, "de-a1", "en", false)
        .await
        .unwrap();
    assert_eq!(started.kind, "placement");
    // Three questions from each of the two zones, the first zone first.
    assert_eq!(started.questions.len(), 2 * crate::placement::PER_ZONE);
    assert_eq!(started.station.xp, 0);
    let again = sessions::start_placement(&pool, &peers, user, "de-a1", "en", false)
        .await
        .unwrap();
    assert_eq!(again.id, started.id);

    // Zone 1 right, zone 2 wrong: start at zone 2.
    for n in 0..started.questions.len() {
        let response = if n < crate::placement::PER_ZONE {
            Some(right_answer(&pool, started.id, n).await)
        } else {
            None
        };
        sessions::answer(&pool, user, started.id, n, response)
            .await
            .unwrap();
    }
    let done = sessions::finish(&pool, &peers, user, started.id, 0)
        .await
        .unwrap();
    let placed = done.placement.clone().unwrap();
    assert_eq!(
        (
            placed.start_zone_id.as_str(),
            placed.start_zone_number,
            placed.zones_passed
        ),
        ("z2", 2, 1)
    );
    assert_eq!((done.xp, done.passed), (0, None));
    assert_eq!(
        done.next_station.as_ref().map(|s| s.name.as_str()),
        Some("Im Café")
    );
    // The stored result comes back the same.
    assert_eq!(
        sessions::load(&pool, user, started.id)
            .await
            .unwrap()
            .result,
        Some(done)
    );

    // Only the placement event: no XP, no new words.
    let events: Vec<(String, Value)> = sqlx::query_as("SELECT type, payload FROM outbox_messages")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].0, "practice.placement-finished");
    assert_eq!(events[0].1["data"]["startZoneId"], "z2");
    assert_eq!(events[0].1["data"]["zoneScores"]["z"], 1.0);

    // Past the first station (learner no longer says "now"), there is no placement test.
    fake.locked.lock().unwrap().push("lesson".into());
    let err = sessions::start_placement(&pool, &peers, Uuid::now_v7(), "de-a1", "en", false)
        .await
        .unwrap_err();
    assert_eq!(err.code.as_deref(), Some("placement-closed"));
}
