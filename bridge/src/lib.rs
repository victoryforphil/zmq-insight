mod sockets;

use std::collections::HashMap;
use std::sync::Arc;

use axum::extract::{DefaultBodyLimit, Query, State};
use axum::http::uri::Authority;
use axum::http::{header, StatusCode};
use axum::middleware::{self, Next};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::json;
use tokio::sync::{mpsc, Semaphore};
use tokio_stream::wrappers::ReceiverStream;
use tokio_stream::StreamExt;
use tower_http::services::ServeDir;

const MAX_MESSAGE_SIZE: usize = 64 * 1024;
const MAX_FRAMES: usize = 32;

#[derive(Clone)]
struct Bridge {
    context: zmq::Context,
    requests: Arc<Semaphore>,
    subscriptions: Arc<Semaphore>,
    lab_rep: String,
    lab_pub: String,
}

pub fn web_app() -> Router {
    router().fallback_service(ServeDir::new("dist"))
}

pub fn router() -> Router {
    let bridge = Bridge {
        context: zmq::Context::new(),
        requests: Arc::new(Semaphore::new(32)),
        subscriptions: Arc::new(Semaphore::new(32)),
        lab_rep: std::env::var("LAB_REP_ENDPOINT")
            .unwrap_or_else(|_| "tcp://127.0.0.1:5555".into()),
        lab_pub: std::env::var("LAB_PUB_ENDPOINT")
            .unwrap_or_else(|_| "tcp://127.0.0.1:5556".into()),
    };

    Router::new()
        .route(
            "/api/health",
            get(|| async { Json(json!({"status": "ok"})) }),
        )
        .route("/api/defaults", get(defaults))
        .route("/api/request", post(request))
        .route("/api/subscribe", get(subscribe))
        .layer(DefaultBodyLimit::max(512 * 1024))
        .layer(middleware::from_fn(local_api))
        .with_state(bridge)
}

async fn local_api(request: axum::extract::Request, next: Next) -> Response {
    let headers = request.headers();
    let Some(host) = headers
        .get(header::HOST)
        .and_then(|value| value.to_str().ok())
    else {
        return error(StatusCode::FORBIDDEN, "A local Host header is required.");
    };
    let is_local = host.parse::<Authority>().is_ok_and(|authority| {
        matches!(
            authority.host().to_ascii_lowercase().as_str(),
            "127.0.0.1" | "localhost" | "[::1]"
        )
    });
    let has_foreign_origin = headers
        .get(header::ORIGIN)
        .is_some_and(|origin| origin != format!("http://{host}").as_str());
    if !is_local
        || has_foreign_origin
        || headers
            .get("sec-fetch-site")
            .is_some_and(|site| site == "cross-site")
    {
        return error(
            StatusCode::FORBIDDEN,
            "The bridge only accepts local, same-origin requests.",
        );
    }
    next.run(request).await
}

fn error(status: StatusCode, message: impl Into<String>) -> Response {
    (status, Json(json!({ "error": message.into() }))).into_response()
}

fn is_endpoint(endpoint: &str) -> bool {
    let Some(address) = endpoint.strip_prefix("tcp://") else {
        return false;
    };
    address.parse::<Authority>().is_ok_and(|authority| {
        let host = authority.host();
        let valid_host = if host.starts_with('[') {
            host.strip_prefix('[')
                .and_then(|host| host.strip_suffix(']'))
                .is_some_and(|host| host.parse::<std::net::Ipv6Addr>().is_ok())
        } else {
            !host.is_empty()
                && host
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || b".-_".contains(&byte))
        };
        valid_host && authority.port_u16().is_some_and(|port| port > 0)
    })
}

async fn defaults(State(bridge): State<Bridge>) -> Json<serde_json::Value> {
    Json(json!([
        {"id": "lab-pub", "name": "Lab telemetry", "type": "SUB", "endpoint": bridge.lab_pub, "prefix": ""},
        {"id": "lab-rep", "name": "Lab echo", "type": "REQ", "endpoint": bridge.lab_rep, "prefix": ""}
    ]))
}

#[derive(Deserialize)]
struct RequestBody {
    endpoint: String,
    frames: Vec<String>,
}

async fn request(State(bridge): State<Bridge>, Json(body): Json<RequestBody>) -> Response {
    if !is_endpoint(&body.endpoint) {
        return error(
            StatusCode::BAD_REQUEST,
            "Enter a TCP endpoint such as tcp://127.0.0.1:5555.",
        );
    }
    if !(1..=MAX_FRAMES).contains(&body.frames.len())
        || body.frames.iter().map(String::len).sum::<usize>() > MAX_MESSAGE_SIZE
    {
        return error(
            StatusCode::BAD_REQUEST,
            "Provide 1–32 text frames totaling at most 64 KiB.",
        );
    }

    let Ok(permit) = bridge.requests.try_acquire_owned() else {
        return error(
            StatusCode::TOO_MANY_REQUESTS,
            "Too many requests are running.",
        );
    };
    match tokio::task::spawn_blocking(move || {
        let _permit = permit;
        sockets::exchange(&bridge.context, &body.endpoint, body.frames)
    })
    .await
    {
        Ok(Ok(exchange)) => Json(exchange).into_response(),
        Ok(Err(zmq::Error::EAGAIN)) => error(
            StatusCode::GATEWAY_TIMEOUT,
            "Request timed out. Check the endpoint and that a REP socket is listening.",
        ),
        Ok(Err(zmq::Error::EMSGSIZE)) => error(
            StatusCode::BAD_GATEWAY,
            "Reply exceeds the 32-frame or 64 KiB limit.",
        ),
        Ok(Err(cause)) => error(StatusCode::BAD_GATEWAY, cause.to_string()),
        Err(_) => error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Request worker stopped unexpectedly.",
        ),
    }
}

async fn subscribe(
    State(bridge): State<Bridge>,
    Query(params): Query<HashMap<String, String>>,
) -> Response {
    let endpoint = params.get("endpoint").map_or("", String::as_str);
    let prefix = params.get("prefix").map_or("", String::as_str);
    if !is_endpoint(endpoint) || prefix.len() > 256 {
        return error(
            StatusCode::BAD_REQUEST,
            "Provide a TCP endpoint and a topic prefix of up to 256 bytes.",
        );
    }
    let Ok(permit) = bridge.subscriptions.try_acquire_owned() else {
        return error(
            StatusCode::TOO_MANY_REQUESTS,
            "Too many subscriptions are open.",
        );
    };
    let (sender, receiver) = mpsc::channel(128);
    let endpoint = endpoint.to_owned();
    let prefix = prefix.to_owned();
    tokio::task::spawn_blocking(move || {
        let _permit = permit;
        if let Err(cause) = sockets::subscribe(&bridge.context, &endpoint, &prefix, &sender) {
            let _ = sender.try_send(Event::default().event("notice").data(cause.to_string()));
        }
    });
    Sse::new(ReceiverStream::new(receiver).map(Ok::<_, std::convert::Infallible>))
        .keep_alive(KeepAlive::default())
        .into_response()
}
