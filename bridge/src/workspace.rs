use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{self, BufReader};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use axum::extract::{Path as RoutePath, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{json, Value};

use crate::{error, is_endpoint, Bridge};

#[derive(Clone, Deserialize, Serialize)]
enum SocketType {
    #[serde(rename = "SUB")]
    Sub,
    #[serde(rename = "REQ")]
    Req,
}

#[derive(Clone, Deserialize, Serialize)]
pub(crate) struct Connection {
    id: String,
    name: String,
    #[serde(rename = "type")]
    socket_type: SocketType,
    endpoint: String,
    prefix: String,
}

#[derive(Clone)]
pub(crate) struct Workspace {
    path: Option<Arc<PathBuf>>,
    defaults: Arc<Vec<Connection>>,
}

impl Workspace {
    pub(crate) fn new(path: Option<PathBuf>) -> Self {
        let defaults = [
            (
                "lab-pub",
                "Lab telemetry",
                SocketType::Sub,
                "LAB_PUB_ENDPOINT",
                "tcp://127.0.0.1:5556",
            ),
            (
                "lab-rep",
                "Lab echo",
                SocketType::Req,
                "LAB_REP_ENDPOINT",
                "tcp://127.0.0.1:5555",
            ),
        ]
        .into_iter()
        .map(|(id, name, socket_type, var, fallback)| Connection {
            id: id.into(),
            name: name.into(),
            socket_type,
            endpoint: std::env::var(var)
                .ok()
                .filter(|value| is_endpoint(value))
                .unwrap_or_else(|| fallback.into()),
            prefix: String::new(),
        })
        .collect();
        Self {
            path: path.map(Arc::new),
            defaults: Arc::new(defaults),
        }
    }
}

fn load_file<T: DeserializeOwned>(path: &Path) -> io::Result<Option<T>> {
    match File::open(path) {
        Ok(file) => Ok(Some(serde_json::from_reader(BufReader::new(file))?)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

fn save_file(path: &Path, value: &impl Serialize) -> io::Result<()> {
    let directory = path.parent().ok_or_else(|| {
        io::Error::new(io::ErrorKind::InvalidInput, "Missing workspace directory")
    })?;
    fs::create_dir_all(directory)?;
    let mut file = tempfile::NamedTempFile::new_in(directory)?;
    serde_json::to_writer_pretty(file.as_file_mut(), value)?;
    file.as_file().sync_all()?;
    file.persist(path)?;
    Ok(())
}

pub(crate) async fn load(State(bridge): State<Bridge>) -> Response {
    let Some(path) = bridge.workspace.path else {
        return Json(json!({"mode": "browser", "connections": &*bridge.workspace.defaults}))
            .into_response();
    };
    match tokio::task::spawn_blocking(move || load_file::<Vec<Connection>>(&path)).await {
        Ok(Ok(saved)) => {
            let connections = saved.as_deref().unwrap_or(&bridge.workspace.defaults);
            Json(json!({"mode": "desktop", "connections": connections})).into_response()
        }
        _ => error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not read the desktop workspace.",
        ),
    }
}

fn layout_path(workspace: &Workspace, mode: &str) -> Option<PathBuf> {
    let name = match mode {
        "wide" => "dock-wide-v1.json",
        "compact" => "dock-compact-v1.json",
        _ => return None,
    };
    Some(workspace.path.as_ref()?.with_file_name(name))
}

pub(crate) async fn load_layout(
    State(bridge): State<Bridge>,
    RoutePath(mode): RoutePath<String>,
) -> Response {
    let Some(path) = layout_path(&bridge.workspace, &mode) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    match tokio::task::spawn_blocking(move || load_file::<Value>(&path)).await {
        Ok(Ok(layout)) => Json(layout).into_response(),
        _ => error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not read the dock layout.",
        ),
    }
}

pub(crate) async fn save_layout(
    State(bridge): State<Bridge>,
    RoutePath(mode): RoutePath<String>,
    Json(layout): Json<Value>,
) -> Response {
    let Some(path) = layout_path(&bridge.workspace, &mode) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    if !layout["grid"].is_object() || !layout["panels"].is_object() {
        return error(StatusCode::BAD_REQUEST, "Invalid dock layout.");
    }
    match tokio::task::spawn_blocking(move || save_file(&path, &layout)).await {
        Ok(Ok(())) => StatusCode::NO_CONTENT.into_response(),
        _ => error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not save the dock layout.",
        ),
    }
}

pub(crate) async fn save(
    State(bridge): State<Bridge>,
    Json(connections): Json<Vec<Connection>>,
) -> Response {
    let Some(path) = bridge.workspace.path else {
        return error(
            StatusCode::METHOD_NOT_ALLOWED,
            "This workspace is saved in the browser.",
        );
    };
    let mut ids = HashSet::new();
    if connections.iter().any(|connection| {
        connection.id.is_empty()
            || connection.id.len() > 64
            || !ids.insert(&connection.id)
            || connection.name.trim().is_empty()
            || connection.name.len() > 256
            || connection.prefix.len() > 256
            || !is_endpoint(&connection.endpoint)
    }) {
        return error(
            StatusCode::BAD_REQUEST,
            "The workspace contains an invalid connection.",
        );
    }
    match tokio::task::spawn_blocking(move || save_file(&path, &connections)).await {
        Ok(Ok(())) => StatusCode::NO_CONTENT.into_response(),
        _ => error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not save the desktop workspace.",
        ),
    }
}
