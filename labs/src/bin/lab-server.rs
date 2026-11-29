use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::json;

const PUBLISH_INTERVAL: Duration = Duration::from_millis(550);

fn publish(socket: &zmq::Socket, sequence: u64) -> zmq::Result<()> {
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let (topic, data) = match (sequence - 1) % 4 {
        0 => (
            "telemetry.pose",
            json!({
                "node": "rover-01", "sequence": sequence, "timestamp_ms": timestamp,
                "position": {"x": (sequence % 250) as f64 / 25.0, "y": 2.18, "z": 0.06},
                "heading_deg": (sequence * 2) % 360, "frame": "map"
            }),
        ),
        1 => (
            "telemetry.power",
            json!({
                "node": "rover-01", "sequence": sequence, "timestamp_ms": timestamp,
                "voltage": 24.8, "current": 1.37, "charge_pct": 84
            }),
        ),
        2 => (
            "system.heartbeat",
            json!({"node": "base-01", "sequence": sequence, "timestamp_ms": timestamp, "status": "ok"}),
        ),
        _ => (
            "sensors.imu",
            json!({
                "node": "rover-01", "sequence": sequence, "timestamp_ms": timestamp,
                "acceleration": [0.02, 0.01, 9.81], "gyro": [0, 0.04, 0.01]
            }),
        ),
    };
    socket.send_multipart([topic.as_bytes(), data.to_string().as_bytes()], 0)
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let rep_endpoint =
        std::env::var("LAB_BIND_REP").unwrap_or_else(|_| "tcp://127.0.0.1:5555".into());
    let pub_endpoint =
        std::env::var("LAB_BIND_PUB").unwrap_or_else(|_| "tcp://127.0.0.1:5556".into());
    let context = zmq::Context::new();
    let reply = context.socket(zmq::REP)?;
    let publisher = context.socket(zmq::PUB)?;
    reply.set_linger(0)?;
    reply.set_ipv6(true)?;
    reply.set_maxmsgsize(64 * 1024)?;
    publisher.set_linger(0)?;
    publisher.set_ipv6(true)?;
    reply.bind(&rep_endpoint)?;
    publisher.bind(&pub_endpoint)?;
    println!("Echo REP: {rep_endpoint}\nTelemetry PUB: {pub_endpoint}");

    let mut sequence = 0;
    let mut next_publish = Instant::now();
    let mut poll = [reply.as_poll_item(zmq::POLLIN)];
    loop {
        if Instant::now() >= next_publish {
            sequence += 1;
            publish(&publisher, sequence)?;
            next_publish = Instant::now() + PUBLISH_INTERVAL;
        }
        let wait = next_publish.saturating_duration_since(Instant::now());
        zmq::poll(&mut poll, wait.as_millis() as i64 + 1)?;
        if poll[0].is_readable() {
            reply.send_multipart(reply.recv_multipart(0)?, 0)?;
        }
    }
}
