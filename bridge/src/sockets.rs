use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use axum::response::sse::Event;
use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use serde::Serialize;
use tokio::sync::mpsc::Sender;
use zmq::SocketEvent;

use crate::{MAX_FRAMES, MAX_MESSAGE_SIZE};

static NEXT_ID: AtomicU64 = AtomicU64::new(1);

#[derive(Serialize)]
struct Frame {
    text: Option<String>,
    base64: String,
    bytes: usize,
}

#[derive(Serialize)]
struct Message {
    id: String,
    at: u128,
    frames: Vec<Frame>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Exchange {
    reply: Message,
    elapsed_ms: u128,
}

fn receive(socket: &zmq::Socket) -> zmq::Result<Message> {
    let mut frames = Vec::new();
    let mut bytes = 0;
    loop {
        let frame = socket.recv_msg(0)?;
        bytes += frame.len();
        if frames.len() < MAX_FRAMES && bytes <= MAX_MESSAGE_SIZE {
            frames.push(Frame {
                text: frame.as_str().map(str::to_owned),
                base64: STANDARD.encode(&frame[..]),
                bytes: frame.len(),
            });
        } else {
            // Drain the remaining parts so a SUB can continue with the next message.
            while socket.get_rcvmore()? {
                socket.recv_msg(0)?;
            }
            return Err(zmq::Error::EMSGSIZE);
        }
        if !socket.get_rcvmore()? {
            break;
        }
    }

    Ok(Message {
        id: NEXT_ID.fetch_add(1, Ordering::Relaxed).to_string(),
        at: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis(),
        frames,
    })
}

pub fn exchange(
    context: &zmq::Context,
    endpoint: &str,
    frames: Vec<String>,
) -> zmq::Result<Exchange> {
    let socket = context.socket(zmq::REQ)?;
    socket.set_linger(0)?;
    socket.set_ipv6(true)?;
    socket.set_immediate(true)?;
    socket.set_sndtimeo(2500)?;
    socket.set_rcvtimeo(2500)?;
    socket.set_maxmsgsize(MAX_MESSAGE_SIZE as i64)?;
    let start = Instant::now();
    socket.connect(endpoint)?;
    socket.send_multipart(frames.iter().map(String::as_bytes), 0)?;
    let reply = receive(&socket)?;
    Ok(Exchange {
        reply,
        elapsed_ms: start.elapsed().as_millis(),
    })
}

fn emit(sender: &Sender<Event>, name: &'static str, value: impl Serialize) {
    if let Ok(event) = Event::default().event(name).json_data(value) {
        let _ = sender.try_send(event);
    }
}

pub fn subscribe(
    context: &zmq::Context,
    endpoint: &str,
    prefix: &str,
    sender: &Sender<Event>,
) -> zmq::Result<()> {
    let socket = context.socket(zmq::SUB)?;
    socket.set_linger(0)?;
    socket.set_ipv6(true)?;
    socket.set_rcvhwm(200)?;
    socket.set_maxmsgsize(MAX_MESSAGE_SIZE as i64)?;
    socket.set_subscribe(prefix.as_bytes())?;

    let address = format!(
        "inproc://monitor-{}",
        NEXT_ID.fetch_add(1, Ordering::Relaxed)
    );
    let monitor = context.socket(zmq::PAIR)?;
    monitor.set_linger(0)?;
    socket.monitor(&address, SocketEvent::ALL as i32)?;
    monitor.connect(&address)?;
    socket.connect(endpoint)?;

    let mut status = "connecting";
    emit(sender, "status", status);
    let mut last_status = Instant::now();
    let mut poll = [
        socket.as_poll_item(zmq::POLLIN),
        monitor.as_poll_item(zmq::POLLIN),
    ];
    while !sender.is_closed() {
        zmq::poll(&mut poll, 200)?;
        if poll[1].is_readable() {
            let parts = monitor.recv_multipart(0)?;
            if let Some(header) = parts.first().filter(|part| part.len() >= 2) {
                let event = u16::from_ne_bytes([header[0], header[1]]);
                let next = match SocketEvent::from_raw(event) {
                    SocketEvent::HANDSHAKE_SUCCEEDED => "connected",
                    SocketEvent::DISCONNECTED
                    | SocketEvent::CONNECT_RETRIED
                    | SocketEvent::HANDSHAKE_FAILED_NO_DETAIL
                    | SocketEvent::HANDSHAKE_FAILED_PROTOCOL
                    | SocketEvent::HANDSHAKE_FAILED_AUTH => "reconnecting",
                    _ => status,
                };
                if next != status {
                    status = next;
                    emit(sender, "status", status);
                    last_status = Instant::now();
                }
            }
        }
        if poll[0].is_readable() {
            match receive(&socket) {
                Ok(message) => emit(sender, "message", message),
                Err(zmq::Error::EMSGSIZE) => emit(
                    sender,
                    "notice",
                    "Skipped a message over the 32-frame or 64 KiB limit.",
                ),
                Err(cause) => return Err(cause),
            }
        }
        if last_status.elapsed() > Duration::from_secs(5) {
            emit(sender, "status", status);
            last_status = Instant::now();
        }
    }
    Ok(())
}
