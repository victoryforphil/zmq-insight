use axum::body::{to_bytes, Body};
use axum::http::{Method, Request, StatusCode};
use serde_json::{json, Value};
use tower::ServiceExt;
use zmq_insight_bridge::router;

fn request(method: Method, path: &str, body: Value) -> Request<Body> {
    Request::builder()
        .method(method)
        .uri(path)
        .header("host", "127.0.0.1:3000")
        .header("origin", "http://127.0.0.1:3000")
        .header("content-type", "application/json")
        .body(Body::from(body.to_string()))
        .unwrap()
}

async fn json_body(response: axum::response::Response) -> Value {
    let bytes = to_bytes(response.into_body(), 512 * 1024).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

#[tokio::test]
async fn request_preserves_empty_and_binary_frames() {
    let socket = zmq::Context::new().socket(zmq::REP).unwrap();
    socket.set_linger(1000).unwrap();
    socket.set_rcvtimeo(2500).unwrap();
    socket.bind("tcp://127.0.0.1:*").unwrap();
    let endpoint = socket.get_last_endpoint().unwrap().unwrap();
    let peer = std::thread::spawn(move || {
        let mut frames = socket.recv_multipart(0).unwrap();
        frames.push(vec![0xff, 0x00]);
        socket.send_multipart(frames, 0).unwrap();
    });

    let response = router(None)
        .oneshot(request(
            Method::POST,
            "/api/request",
            json!({
                "endpoint": endpoint, "frames": ["ping", ""]
            }),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        json_body(response).await["reply"]["frames"],
        json!([
            {"text": "ping", "base64": "cGluZw==", "bytes": 4},
            {"text": "", "base64": "", "bytes": 0},
            {"text": null, "base64": "/wA=", "bytes": 2}
        ])
    );
    peer.join().unwrap();
}

#[tokio::test]
async fn desktop_saves_empty_workspaces_and_rejects_cross_origin_writes() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().join("desktop").join("connections.json");
    let app = router(Some(path.clone()));
    let initial = app
        .clone()
        .oneshot(request(Method::GET, "/api/workspace", Value::Null))
        .await
        .unwrap();
    assert_eq!(
        json_body(initial).await["connections"]
            .as_array()
            .unwrap()
            .len(),
        2
    );

    let mut foreign = request(Method::PUT, "/api/workspace", json!([]));
    foreign
        .headers_mut()
        .insert("origin", "http://127.0.0.1:4000".parse().unwrap());
    let blocked = app.clone().oneshot(foreign).await.unwrap();
    assert_eq!(blocked.status(), StatusCode::FORBIDDEN);
    assert!(!path.exists());

    let saved = app
        .oneshot(request(Method::PUT, "/api/workspace", json!([])))
        .await
        .unwrap();
    assert_eq!(saved.status(), StatusCode::NO_CONTENT);
    let reopened = router(Some(path))
        .oneshot(request(Method::GET, "/api/workspace", Value::Null))
        .await
        .unwrap();
    assert_eq!(
        json_body(reopened).await,
        json!({"mode": "desktop", "connections": []})
    );
}

#[tokio::test]
async fn desktop_persists_wide_and_compact_layouts_independently() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().join("connections.json");
    let app = router(Some(path.clone()));
    let layout = json!({"grid": {}, "panels": {"traffic": {}}});
    let saved = app
        .clone()
        .oneshot(request(Method::PUT, "/api/layout/wide", layout.clone()))
        .await
        .unwrap();
    assert_eq!(saved.status(), StatusCode::NO_CONTENT);

    let reopened = router(Some(path));
    let wide = reopened
        .clone()
        .oneshot(request(Method::GET, "/api/layout/wide", Value::Null))
        .await
        .unwrap();
    assert_eq!(json_body(wide).await, layout);
    let compact = reopened
        .oneshot(request(Method::GET, "/api/layout/compact", Value::Null))
        .await
        .unwrap();
    assert_eq!(json_body(compact).await, Value::Null);
}
